from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import hashlib
from fastapi import APIRouter, Depends, HTTPException, Query, Header
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import models
from app.schemas.schemas import *
from app.config import settings

router = APIRouter()


def password_hash(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def make_token(user: models.User) -> str:
    payload = f"{user.id}:{user.role}:{user.email}"
    signature = hashlib.sha256((payload + settings.secret_key).encode("utf-8")).hexdigest()
    return f"{payload}:{signature}"


def get_current_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Authentication required")
    token = authorization[7:].strip()
    parts = token.rsplit(":", 1)
    if len(parts) != 2:
        raise HTTPException(401, "Invalid authentication token")
    payload, signature = parts
    if hashlib.sha256((payload + settings.secret_key).encode("utf-8")).hexdigest() != signature:
        raise HTTPException(401, "Invalid authentication token")
    try:
        user_id = int(payload.split(":", 1)[0])
    except ValueError:
        raise HTTPException(401, "Invalid authentication token")
    user = db.get(models.User, user_id)
    if not user or not user.is_active:
        raise HTTPException(401, "Inactive or unknown user")
    return user


def require_admin(current_user: models.User = Depends(get_current_user)):
    if current_user.role != "admin":
        raise HTTPException(403, "Administrator access required")
    return current_user


def next_purchase_number(db: Session) -> str:
    count = db.scalar(select(func.count(models.PurchaseOrder.id))) or 0
    return f"PO-{datetime.now().strftime('%Y%m%d')}-{count + 1:04d}"


def next_bill_number(db: Session) -> str:
    count = db.scalar(select(func.count(models.Sale.id))) or 0
    return f"BILL-{datetime.now().strftime('%Y%m%d')}-{count + 1:04d}"


@router.get("/next-numbers")
def next_numbers(db: Session = Depends(get_db)):
    return {"purchase_order": next_purchase_number(db), "bill": next_bill_number(db)}


@router.post("/suppliers", response_model=SupplierOut)
def create_supplier(payload: SupplierCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    obj = models.Supplier(**payload.model_dump())
    db.add(obj); db.commit(); db.refresh(obj); return obj


@router.get("/suppliers", response_model=list[SupplierOut])
def list_suppliers(db: Session = Depends(get_db)):
    return db.scalars(select(models.Supplier).order_by(models.Supplier.id)).all()


@router.post("/customers", response_model=CustomerOut)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    obj = models.Customer(**payload.model_dump())
    db.add(obj); db.commit(); db.refresh(obj); return obj


@router.get("/customers", response_model=list[CustomerOut])
def list_customers(db: Session = Depends(get_db)):
    return db.scalars(select(models.Customer).order_by(models.Customer.id)).all()


@router.post("/products", response_model=ProductOut)
def create_product(payload: ProductCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    if db.scalar(select(models.Product).where(models.Product.sku == payload.sku)):
        raise HTTPException(409, "SKU already exists")
    obj = models.Product(**payload.model_dump())
    db.add(obj); db.commit(); db.refresh(obj); return obj


@router.get("/products", response_model=list[ProductOut])
def list_products(low_stock: bool = False, db: Session = Depends(get_db)):
    stmt = select(models.Product)
    if low_stock:
        stmt = stmt.where(models.Product.stock_quantity <= models.Product.reorder_level)
    return db.scalars(stmt.order_by(models.Product.name)).all()


@router.post("/purchase-orders")
def create_purchase(payload: PurchaseCreate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if not db.get(models.Supplier, payload.supplier_id): raise HTTPException(404, "Supplier not found")
    order_number = payload.order_number or next_purchase_number(db)
    if db.scalar(select(models.PurchaseOrder).where(models.PurchaseOrder.order_number == order_number)):
        raise HTTPException(409, "Order number already exists")
    order = models.PurchaseOrder(supplier_id=payload.supplier_id, order_number=order_number,
                                 expected_date=payload.expected_date, notes=payload.notes)
    for item in payload.items:
        if not db.get(models.Product, item.product_id): raise HTTPException(404, f"Product {item.product_id} not found")
        order.items.append(models.PurchaseOrderItem(product_id=item.product_id, quantity=item.quantity,
                                                     purchase_price=item.purchase_price))
    db.add(order); db.commit(); db.refresh(order)
    return {"id": order.id, "order_number": order.order_number, "status": order.status.value}


@router.post("/purchase-orders/{order_ref}/receive")
def receive_purchase(order_ref: str, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    order = db.get(models.PurchaseOrder, int(order_ref)) if order_ref.isdigit() else db.scalar(
        select(models.PurchaseOrder).where(models.PurchaseOrder.order_number == order_ref)
    )
    if not order: raise HTTPException(404, "Purchase order not found")
    if order.status == models.PurchaseStatus.RECEIVED: raise HTTPException(409, "Already received")
    try:
        for item in order.items:
            remaining = item.quantity - item.received_quantity
            if remaining <= 0: continue
            product = db.get(models.Product, item.product_id)
            item.received_quantity += remaining
            product.stock_quantity += remaining
            product.purchase_price = item.purchase_price
            db.add(models.StockMovement(product_id=product.id, movement_type="purchase_in",
                                        quantity=remaining, reference_type="purchase_order", reference_id=order.id))
        order.status = models.PurchaseStatus.RECEIVED
        db.commit()
    except Exception:
        db.rollback(); raise
    return {"id": order.id, "status": "received"}


@router.post("/sales")
def create_sale(payload: SaleCreate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    bill_number = payload.bill_number or next_bill_number(db)
    if db.scalar(select(models.Sale).where(models.Sale.bill_number == bill_number)):
        raise HTTPException(409, "Bill number already exists")
    if payload.customer_id and not db.get(models.Customer, payload.customer_id): raise HTTPException(404, "Customer not found")
    if payload.gst_percent < 0 or payload.gst_percent > 100:
        raise HTTPException(400, "GST percentage must be between 0 and 100")
    if payload.discount < 0:
        raise HTTPException(400, "Discount cannot be negative")

    sale = models.Sale(bill_number=bill_number, customer_id=payload.customer_id,
                       discount=payload.discount, tax=Decimal("0"), paid_amount=payload.paid_amount,
                       notes=payload.notes)
    try:
        subtotal = Decimal("0")
        for data in payload.items:
            product = db.get(models.Product, data.product_id)
            if not product: raise HTTPException(404, f"Product {data.product_id} not found")
            if product.stock_quantity < data.quantity: raise HTTPException(409, f"Insufficient stock: {product.name}")
            price = data.unit_price if data.unit_price is not None else product.selling_price
            line_total = price * data.quantity
            subtotal += line_total
            product.stock_quantity -= data.quantity
            sale.items.append(models.SaleItem(product_id=product.id, quantity=data.quantity,
                                              unit_price=price, purchase_price=product.purchase_price))
            db.add(models.StockMovement(product_id=product.id, movement_type="sale_out",
                                        quantity=-data.quantity, reference_type="sale", reference_id=None))
        sale.subtotal = subtotal
        if payload.discount > subtotal:
            raise HTTPException(400, "Discount cannot exceed subtotal")
        taxable_amount = subtotal - payload.discount
        if payload.gst_percent > 0:
            gst_amount = (taxable_amount * payload.gst_percent / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        else:
            gst_amount = payload.tax
        sale.tax = gst_amount
        sale.total_amount = (taxable_amount + gst_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if payload.paid_amount >= sale.total_amount: sale.status = models.BillStatus.PAID
        elif payload.paid_amount > 0: sale.status = models.BillStatus.PARTIAL
        else: sale.status = models.BillStatus.UNPAID
        db.add(sale); db.flush()
        for movement in db.new:
            if isinstance(movement, models.StockMovement): movement.reference_id = sale.id
        if payload.paid_amount > 0:
            db.add(models.Payment(direction=models.PaymentDirection.IN, amount=payload.paid_amount,
                                  customer_id=payload.customer_id, sale_id=sale.id, method="cash"))
        db.commit(); db.refresh(sale)
    except Exception:
        db.rollback(); raise
    return {"id": sale.id, "bill_number": sale.bill_number, "total_amount": sale.total_amount,
            "paid_amount": sale.paid_amount, "status": sale.status.value}


@router.post("/payments")
def create_payment(payload: PaymentCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    direction = models.PaymentDirection(payload.direction)

    if payload.customer_id is not None and payload.supplier_id is not None:
        raise HTTPException(400, "Select either a customer or a supplier, not both")
    if payload.customer_id is None and payload.supplier_id is None:
        raise HTTPException(400, "Select a customer or supplier")
    if payload.amount <= 0:
        raise HTTPException(400, "Payment amount must be greater than zero")

    if payload.customer_id is not None:
        customer = db.get(models.Customer, payload.customer_id)
        if not customer:
            raise HTTPException(404, "Customer not found")
        if payload.sale_id:
            sale = db.get(models.Sale, payload.sale_id)
            if not sale:
                raise HTTPException(404, "Sale not found")
            if sale.customer_id != payload.customer_id:
                raise HTTPException(400, "Sale does not belong to this customer")
        if direction != models.PaymentDirection.IN:
            raise HTTPException(400, "Customer payments must be received (IN)")
    else:
        supplier = db.get(models.Supplier, payload.supplier_id)
        if not supplier:
            raise HTTPException(404, "Supplier not found")
        if direction != models.PaymentDirection.OUT:
            raise HTTPException(400, "Supplier payments must be paid (OUT)")

    payment_data = payload.model_dump()
    payment_data.pop("direction", None)
    payment = models.Payment(**payment_data, direction=direction)

    if direction == models.PaymentDirection.IN and payload.sale_id:
        sale = db.get(models.Sale, payload.sale_id)
        balance = sale.total_amount - sale.paid_amount
        if payload.amount > balance:
            raise HTTPException(400, "Payment amount exceeds the outstanding balance")
        sale.paid_amount += payload.amount
        sale.status = models.BillStatus.PAID if sale.paid_amount >= sale.total_amount else models.BillStatus.PARTIAL

    db.add(payment)
    db.commit()
    db.refresh(payment)
    return {"id": payment.id, "amount": payment.amount, "direction": payment.direction.value}


@router.post("/expenses")
def create_expense(payload: ExpenseCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    expense = models.Expense(**payload.model_dump())
    db.add(expense); db.commit(); db.refresh(expense)
    return {"id": expense.id, "category": expense.category, "amount": expense.amount}


@router.get("/reports/stock")
def stock_report(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    products = db.scalars(select(models.Product).where(models.Product.is_active == True).order_by(models.Product.name)).all()
    return [{"id": p.id, "sku": p.sku, "name": p.name, "stock_quantity": p.stock_quantity,
             "reorder_level": p.reorder_level, "stock_value": p.stock_quantity * p.purchase_price,
             "low_stock": p.stock_quantity <= p.reorder_level} for p in products]


@router.get("/reports/accounts")
def account_report(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    receivable = db.scalar(select(func.coalesce(func.sum(models.Sale.total_amount - models.Sale.paid_amount), 0)).where(models.Sale.status != models.BillStatus.PAID)) or Decimal("0")
    total_paid_sales = db.scalar(select(func.coalesce(func.sum(models.Sale.paid_amount), 0))) or Decimal("0")
    purchase_paid = db.scalar(select(func.coalesce(func.sum(models.Payment.amount), 0)).where(models.Payment.direction == models.PaymentDirection.OUT)) or Decimal("0")
    return {"credit_receivable": receivable, "debit_purchase_payments": purchase_paid,
            "cash_collected": total_paid_sales}


@router.get("/reports/profit-loss")
def profit_loss(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    sales = db.query(models.Sale).all()
    sales_revenue = sum((s.total_amount for s in sales), Decimal("0"))
    cost = sum((item.quantity * item.purchase_price for s in sales for item in s.items), Decimal("0"))
    expenses = db.scalar(select(func.coalesce(func.sum(models.Expense.amount), 0))) or Decimal("0")
    gross_profit = sales_revenue - cost
    net_profit = gross_profit - expenses
    return {"sales_revenue": sales_revenue, "cost_of_goods_sold": cost,
            "expenses": expenses, "gross_profit": gross_profit, "net_profit": net_profit}


@router.get("/sales")
def list_sales(db: Session = Depends(get_db)):
    sales = db.scalars(select(models.Sale).order_by(models.Sale.id.desc())).all()
    result = []
    for sale in sales:
        customer = db.get(models.Customer, sale.customer_id) if sale.customer_id else None
        sizes = ", ".join(sorted(set((db.get(models.Product, item.product_id).size or "-"
                                      for item in sale.items if db.get(models.Product, item.product_id)))))
        result.append({"id": sale.id, "bill_number": sale.bill_number, "bill_date": sale.bill_date,
                       "customer_name": customer.name if customer else "Walk-in Customer", "size": sizes,
                       "subtotal": sale.subtotal, "discount": sale.discount, "tax": sale.tax,
                       "total_amount": sale.total_amount, "paid_amount": sale.paid_amount,
                       "balance": sale.total_amount - sale.paid_amount, "status": sale.status.value})
    return result


@router.get("/sales/{sale_id}")
def sale_detail(sale_id: int, db: Session = Depends(get_db)):
    sale = db.get(models.Sale, sale_id)
    if not sale:
        raise HTTPException(404, "Sale not found")
    customer = db.get(models.Customer, sale.customer_id) if sale.customer_id else None
    items = []
    for item in sale.items:
        product = db.get(models.Product, item.product_id)
        items.append({"name": product.name if product else "Product", "sku": product.sku if product else "",
                      "size": product.size if product and product.size else "-",
                      "quantity": item.quantity, "unit_price": item.unit_price,
                      "line_total": item.quantity * item.unit_price})
    return {"id": sale.id, "bill_number": sale.bill_number, "bill_date": sale.bill_date,
            "customer": {"name": customer.name if customer else "Walk-in Customer",
                         "phone": customer.phone if customer else ""} if customer else {"name": "Walk-in Customer", "phone": ""},
            "items": items, "subtotal": sale.subtotal, "discount": sale.discount, "tax": sale.tax,
            "total_amount": sale.total_amount, "paid_amount": sale.paid_amount,
            "balance": sale.total_amount - sale.paid_amount, "status": sale.status.value}


@router.get("/purchase-orders")
def list_purchase_orders(db: Session = Depends(get_db)):
    orders = db.scalars(select(models.PurchaseOrder).order_by(models.PurchaseOrder.id.desc())).all()
    result = []
    for order in orders:
        supplier = db.get(models.Supplier, order.supplier_id)
        sizes = ", ".join(sorted(set((db.get(models.Product, item.product_id).size or "-"
                                      for item in order.items if db.get(models.Product, item.product_id)))))
        total = sum((item.quantity * item.purchase_price for item in order.items), Decimal("0"))
        result.append({"id": order.id, "order_number": order.order_number, "order_date": order.order_date,
                       "supplier_name": supplier.name if supplier else "", "status": order.status.value,
                       "size": sizes,
                       "total_amount": total})
    return result


@router.get("/purchase-orders/{order_id}")
def purchase_order_detail(order_id: int, db: Session = Depends(get_db)):
    order = db.get(models.PurchaseOrder, order_id)
    if not order:
        raise HTTPException(404, "Purchase order not found")
    supplier = db.get(models.Supplier, order.supplier_id)
    items = []
    for item in order.items:
        product = db.get(models.Product, item.product_id)
        items.append({"name": product.name if product else "Product", "sku": product.sku if product else "",
                      "size": product.size if product and product.size else "-",
                      "quantity": item.quantity, "received_quantity": item.received_quantity,
                      "purchase_price": item.purchase_price,
                      "line_total": item.quantity * item.purchase_price})
    total = sum((item["line_total"] for item in items), Decimal("0"))
    return {"id": order.id, "order_number": order.order_number, "order_date": order.order_date,
            "expected_date": order.expected_date, "status": order.status.value,
            "supplier": {"name": supplier.name if supplier else "", "phone": supplier.phone if supplier else "",
                         "address": supplier.address if supplier else ""},
            "items": items, "total_amount": total}


@router.get("/reports/customers")
def customer_report(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    result = []
    for customer in db.scalars(select(models.Customer).order_by(models.Customer.name)).all():
        sales = db.scalars(select(models.Sale).where(models.Sale.customer_id == customer.id)).all()
        total = sum((sale.total_amount for sale in sales), Decimal("0"))
        paid = sum((sale.paid_amount for sale in sales), Decimal("0"))
        result.append({"id": customer.id, "name": customer.name, "phone": customer.phone,
                       "total_billed": total, "paid_amount": paid,
                       "balance_due": total - paid, "bill_count": len(sales)})
    return result


@router.get("/reports/suppliers")
def supplier_report(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    result = []
    for supplier in db.scalars(select(models.Supplier).order_by(models.Supplier.name)).all():
        orders = db.scalars(select(models.PurchaseOrder).where(models.PurchaseOrder.supplier_id == supplier.id)).all()
        purchase_total = sum((item.quantity * item.purchase_price
                              for order in orders for item in order.items), Decimal("0"))
        paid = db.scalar(select(func.coalesce(func.sum(models.Payment.amount), 0)).where(
            models.Payment.supplier_id == supplier.id,
            models.Payment.direction == models.PaymentDirection.OUT)) or Decimal("0")
        result.append({"id": supplier.id, "name": supplier.name, "phone": supplier.phone,
                       "purchase_amount": purchase_total, "paid_amount": paid,
                       "balance_due": purchase_total - paid, "order_count": len(orders)})
    return result


@router.get("/reports/customers/{customer_id}")
def customer_detail_report(customer_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    customer = db.get(models.Customer, customer_id)
    if not customer:
        raise HTTPException(404, "Customer not found")
    sales = db.scalars(select(models.Sale).where(models.Sale.customer_id == customer_id).order_by(models.Sale.id.desc())).all()
    bills = []
    for sale in sales:
        bills.append({"id": sale.id, "bill_number": sale.bill_number, "bill_date": sale.bill_date,
                      "total_amount": sale.total_amount, "paid_amount": sale.paid_amount,
                      "balance_due": sale.total_amount - sale.paid_amount, "status": sale.status.value})
    total = sum((sale.total_amount for sale in sales), Decimal("0"))
    paid = sum((sale.paid_amount for sale in sales), Decimal("0"))
    return {"customer": {"id": customer.id, "name": customer.name, "phone": customer.phone, "address": customer.address},
            "summary": {"total_billed": total, "paid_amount": paid, "balance_due": total - paid}, "bills": bills}


@router.get("/reports/suppliers/{supplier_id}")
def supplier_detail_report(supplier_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    supplier = db.get(models.Supplier, supplier_id)
    if not supplier:
        raise HTTPException(404, "Supplier not found")
    orders = db.scalars(select(models.PurchaseOrder).where(models.PurchaseOrder.supplier_id == supplier_id).order_by(models.PurchaseOrder.id.desc())).all()
    purchase_orders = []
    for order in orders:
        total = sum((item.quantity * item.purchase_price for item in order.items), Decimal("0"))
        purchase_orders.append({"id": order.id, "order_number": order.order_number,
                                "order_date": order.order_date, "status": order.status.value,
                                "total_amount": total})
    purchase_total = sum((order["total_amount"] for order in purchase_orders), Decimal("0"))
    paid = db.scalar(select(func.coalesce(func.sum(models.Payment.amount), 0)).where(
        models.Payment.supplier_id == supplier_id,
        models.Payment.direction == models.PaymentDirection.OUT)) or Decimal("0")
    return {"supplier": {"id": supplier.id, "name": supplier.name, "phone": supplier.phone, "address": supplier.address},
            "summary": {"purchase_amount": purchase_total, "paid_amount": paid,
                        "balance_due": purchase_total - paid}, "purchase_orders": purchase_orders}


@router.post("/auth/login")
def login(payload: dict, db: Session = Depends(get_db)):
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""
    user = db.scalar(select(models.User).where(models.User.email == email))
    if not user or not user.is_active or user.password_hash != password_hash(password):
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": make_token(user), "token_type": "bearer",
            "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}


@router.get("/auth/me")
def auth_me(current_user: models.User = Depends(get_current_user)):
    return {"id": current_user.id, "name": current_user.name,
            "email": current_user.email, "role": current_user.role}
