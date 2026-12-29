from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class SupplierCreate(ORMModel):
    name: str
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst_number: str | None = None


class SupplierOut(SupplierCreate):
    id: int


class CustomerCreate(ORMModel):
    name: str
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst_number: str | None = None


class CustomerOut(CustomerCreate):
    id: int


class ProductCreate(ORMModel):
    sku: str
    name: str
    category: str | None = None
    size: str | None = None
    color: str | None = None
    unit: str = "piece"
    purchase_price: Decimal = 0
    selling_price: Decimal = 0
    stock_quantity: int = 0
    reorder_level: int = 5


class ProductOut(ProductCreate):
    id: int


class PurchaseItemCreate(ORMModel):
    product_id: int
    quantity: int
    purchase_price: Decimal


class PurchaseCreate(ORMModel):
    supplier_id: int
    order_number: str | None = None
    expected_date: datetime | None = None
    notes: str | None = None
    items: list[PurchaseItemCreate]


class ReceiveCreate(ORMModel):
    items: list[dict]


class SaleItemCreate(ORMModel):
    product_id: int
    quantity: int
    unit_price: Decimal | None = None


class SaleCreate(ORMModel):
    bill_number: str | None = None
    customer_id: int | None = None
    discount: Decimal = 0
    gst_percent: Decimal = 0
    tax: Decimal = 0
    paid_amount: Decimal = 0
    notes: str | None = None
    items: list[SaleItemCreate]


class PaymentCreate(ORMModel):
    direction: str = "in"
    amount: Decimal
    method: str = "cash"
    reference: str | None = None
    customer_id: int | None = None
    supplier_id: int | None = None
    sale_id: int | None = None
    notes: str | None = None


class ExpenseCreate(ORMModel):
    category: str
    amount: Decimal
    description: str | None = None
