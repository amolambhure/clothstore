from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
import hashlib
from app.models import models

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base.metadata.create_all(bind=engine)


def seed_test_admin():
    db = TestingSessionLocal()
    try:
        if not db.query(models.User).filter(models.User.email == "admin@test.local").first():
            db.add(models.User(name="Test Admin", email="admin@test.local",
                               password_hash=hashlib.sha256("admin123".encode()).hexdigest(),
                               role="admin", is_active=True))
            db.commit()
    finally:
        db.close()

seed_test_admin()


def override_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_db
client = TestClient(app)
login = client.post("/api/v1/auth/login", json={"email": "admin@test.local", "password": "admin123"})
if login.status_code == 200:
    client.headers.update({"Authorization": f"Bearer {login.json()['access_token']}"})


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_full_stock_and_sale_flow():
    supplier = client.post("/api/v1/suppliers", json={"name": "Textile Co"})
    assert supplier.status_code == 200
    product = client.post("/api/v1/products", json={"sku": "SHIRT-001", "name": "Cotton Shirt",
                                                 "purchase_price": 400, "selling_price": 650,
                                                 "stock_quantity": 0}).json()
    purchase = client.post("/api/v1/purchase-orders", json={
        "supplier_id": supplier.json()["id"], "order_number": "PO-001",
        "items": [{"product_id": product["id"], "quantity": 10, "purchase_price": 400}]
    }).json()
    received = client.post(f"/api/v1/purchase-orders/{purchase['id']}/receive")
    assert received.status_code == 200

    sale = client.post("/api/v1/sales", json={
        "bill_number": "BILL-001", "paid_amount": 1300,
        "items": [{"product_id": product["id"], "quantity": 2}]
    })
    assert sale.status_code == 200
    assert sale.json()["status"] == "paid"

    stock = client.get("/api/v1/reports/stock").json()
    assert stock[0]["stock_quantity"] == 8


def test_payment_requires_one_party_type():
    customer = client.post("/api/v1/customers", json={"name": "Payment Customer"}).json()
    supplier = client.post("/api/v1/suppliers", json={"name": "Payment Supplier"}).json()

    both = client.post("/api/v1/payments", json={
        "direction": "in", "amount": 100,
        "customer_id": customer["id"], "supplier_id": supplier["id"]
    })
    assert both.status_code == 400

    supplier_payment = client.post("/api/v1/payments", json={
        "direction": "out", "amount": 250,
        "supplier_id": supplier["id"], "method": "cash"
    })
    assert supplier_payment.status_code == 200


def test_auto_number_and_print_detail_endpoints():
    numbers = client.get("/api/v1/next-numbers")
    assert numbers.status_code == 200
    assert numbers.json()["bill"].startswith("BILL-")
    assert numbers.json()["purchase_order"].startswith("PO-")

    supplier = client.post("/api/v1/suppliers", json={"name": "Printer Supplier"}).json()
    product = client.post("/api/v1/products", json={
        "sku": "PRINT-001", "name": "Print Fabric",
        "purchase_price": 100, "selling_price": 150
    }).json()
    purchase = client.post("/api/v1/purchase-orders", json={
        "supplier_id": supplier["id"],
        "items": [{"product_id": product["id"], "quantity": 1, "purchase_price": 100}]
    }).json()
    detail = client.get(f"/api/v1/purchase-orders/{purchase['id']}")
    assert detail.status_code == 200
    assert detail.json()["order_number"]


def test_gst_is_calculated_from_percentage():
    product = client.post("/api/v1/products", json={
        "sku": "GST-001", "name": "GST Fabric",
        "purchase_price": 100, "selling_price": 200, "stock_quantity": 10
    }).json()
    sale = client.post("/api/v1/sales", json={
        "bill_number": "GST-BILL-001", "gst_percent": 18,
        "paid_amount": 236,
        "items": [{"product_id": product["id"], "quantity": 1}]
    })
    assert sale.status_code == 200
    assert sale.json()["total_amount"] == 236


def test_customer_and_supplier_detail_reports():
    customer = client.post("/api/v1/customers", json={"name": "Report Customer", "phone": "9999999999"}).json()
    supplier = client.post("/api/v1/suppliers", json={"name": "Report Supplier", "phone": "8888888888"}).json()

    customer_detail = client.get(f"/api/v1/reports/customers/{customer['id']}")
    supplier_detail = client.get(f"/api/v1/reports/suppliers/{supplier['id']}")

    assert customer_detail.status_code == 200
    assert customer_detail.json()["customer"]["name"] == "Report Customer"
    assert "bills" in customer_detail.json()

    assert supplier_detail.status_code == 200
    assert supplier_detail.json()["supplier"]["name"] == "Report Supplier"
    assert "purchase_orders" in supplier_detail.json()


def test_staff_login_role_permissions():
    db = TestingSessionLocal()
    try:
        staff = db.query(models.User).filter(models.User.email == "staff@test.local").first()
        if not staff:
            db.add(models.User(name="Test Staff", email="staff@test.local",
                               password_hash=hashlib.sha256("staff123".encode()).hexdigest(),
                               role="staff", is_active=True))
            db.commit()
    finally:
        db.close()

    login = client.post("/api/v1/auth/login", json={"email": "staff@test.local", "password": "staff123"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "staff"

    staff_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert client.get("/api/v1/reports/accounts", headers=staff_headers).status_code == 403
    assert client.post("/api/v1/products", headers=staff_headers,
                       json={"sku": "STAFF-NO", "name": "Forbidden", "selling_price": 10}).status_code == 403
