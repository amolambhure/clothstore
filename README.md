# Cloth Shop Billing API

FastAPI + SQLAlchemy billing, inventory, purchase, credit, payment, expense, and reporting API.

## Features

- Product/SKU and stock management
- Suppliers, customers, and customer credit balances
- Purchase orders and inward stock receiving
- Sales bills with paid, partial, or unpaid status
- Payment recording and debit/credit reporting
- Stock valuation and low-stock reports
- Profit/loss report
- SQLite local development and PostgreSQL production support
- Docker and Alembic support

## Local setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload
```

Open `http://localhost:8000/docs` for Swagger UI.

## PostgreSQL with Docker

```bash
docker compose up --build
```

API: `http://localhost:8000`  
Swagger: `http://localhost:8000/docs`

## Main endpoints

- `/api/v1/products`
- `/api/v1/suppliers`
- `/api/v1/customers`
- `/api/v1/purchase-orders`
- `/api/v1/purchase-orders/{id}/receive`
- `/api/v1/sales`
- `/api/v1/payments`
- `/api/v1/expenses`
- `/api/v1/reports/stock`
- `/api/v1/reports/accounts`
- `/api/v1/reports/profit-loss`

## Free hosting deployment

Recommended free stack:

- Frontend: Cloudflare Pages
- Backend: Render
- Database: Neon PostgreSQL

### Backend environment variables on Render

```text
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST/DATABASE?sslmode=require
SECRET_KEY=replace-with-a-long-random-secret
CORS_ORIGINS=https://YOUR-SITE.pages.dev
```

Render settings:

- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/health`
- Manifest: `render.yaml`

### Frontend deployment on Cloudflare Pages

- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- API proxy: `frontend/public/_redirects`

Change the Render backend URL in `frontend/public/_redirects` after the service is created.

## Production notes

Set a strong `SECRET_KEY`, use PostgreSQL over a private network, enable HTTPS and authentication before public deployment, and back up PostgreSQL regularly.
