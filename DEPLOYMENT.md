# Mahavir Cloth — Free Hosting Deployment Guide

This document records every step used to deploy the Mahavir Cloth & Readymade Shop application using free hosting services.

## Live Services

- GitHub repository: https://github.com/amolambhure/clothstore
- Cloudflare website: https://clothstore.pages.dev
- Render API service: https://mahavir-cloth-api.onrender.com
- API health check: https://mahavir-cloth-api.onrender.com/health
- API documentation: https://mahavir-cloth-api.onrender.com/docs
- Neon database console: https://console.neon.tech
- Render dashboard: https://dashboard.render.com
- Cloudflare dashboard: https://dash.cloudflare.com

## Application Accounts

Administrator:

- Email: `admin@mahavir.local`
- Password: `admin123`

Billing staff:

- Email: `staff@mahavir.local`
- Password: `staff123`

Change these passwords before real public use.

## Architecture

- React/Vite frontend hosted on Cloudflare Pages.
- FastAPI backend hosted on Render.
- PostgreSQL database hosted by Neon.
- GitHub repository contains the frontend and backend source.
- Cloudflare pushes or rebuilds after new commits.
- Render rebuilds and restarts after new commits.

## 1. Prepare the Project

The project root contains:

- `app/` — FastAPI application
- `frontend/` — React/Vite interface
- `requirements.txt` — Python dependencies
- `render.yaml` — Render Blueprint configuration
- `runtime.txt` — Python runtime
- `.python-version` — Python version selection
- `Dockerfile` — optional Docker deployment
- `docker-compose.yml` — local PostgreSQL setup
- `.env.example` — environment variable example
- `README.md` — basic project setup

The local database URL was stored in `.env`, but `.env` is excluded from GitHub.

## 2. Push the Project to GitHub

Create or open the GitHub repository:

- Repository: https://github.com/amolambhure/clothstore

Initialize and push the project:

```bash
cd '/Users/macbook/Desktop/cloth project'
git init
git add .
git -c user.name='Mahavir Cloth' -c user.email='admin@mahavir.local' commit -m 'Prepare cloth shop for free cloud hosting'
git branch -M main
git remote add origin https://github.com/amolambhure/clothstore.git
git push -u origin main
```

If the repository remote already exists:

```bash
cd '/Users/macbook/Desktop/cloth project'
git remote set-url origin https://github.com/amolambhure/clothstore.git
git push -u origin main
```

## 3. Create the Neon PostgreSQL Database

Open:

- https://console.neon.tech

Sign in with GitHub or email.

Create:

- Organization: `org-fancy-feather-63537004`
- Project: `quiet-bonus-82122342`
- Branch: `production`
- Database: `neondb`

Neon provides a PostgreSQL connection string. It has this format:

```text
postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require&channel_binding=require
```

SQLAlchemy requires the `psycopg` prefix:

```text
postgresql+psycopg://USER:PASSWORD@HOST/DATABASE?sslmode=require&channel_binding=require
```

Keep this URL secret. Never commit it to GitHub.

## 4. Initialize the Neon Database

Create a local `.env` file:

```text
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST/DATABASE?sslmode=require&channel_binding=require
SECRET_KEY=replace-with-a-random-secret
CORS_ORIGINS=https://clothstore.pages.dev
```

Do not use the example database URL. Generate a unique secret:

```bash
openssl rand -hex 32
```

Create the database tables and seed users:

```bash
cd '/Users/macbook/Desktop/cloth project'
.venv/bin/python - <<'PY'
from dotenv import dotenv_values
import os

values = dotenv_values('.env')
os.environ.update({k: v for k, v in values.items() if v is not None})

from app.database import Base, engine
import app.main

Base.metadata.create_all(bind=engine)
print('Neon PostgreSQL tables created and users seeded.')
PY
```

This creates the FastAPI SQLAlchemy tables and the seeded administrator and staff users.

## 5. Deploy the FastAPI API on Render

Open:

- https://dashboard.render.com
- Blueprint URL: https://dashboard.render.com/blueprint/new?repo=https://github.com/amolambhure/clothstore

Complete Render email verification.

Render checks `render.yaml` for the service configuration.

The Blueprint includes:

- Service name: `mahavir-cloth-api`
- Runtime: Python
- Plan: Free
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/health`

The repository runtime files pin Python 3.12:

```text
runtime.txt:
python-3.12.11

.python-version:
3.12.11
```

## 6. Configure Render Environment Variables

Add these values in the Render service:

### DATABASE_URL

Use the Neon PostgreSQL URL converted to SQLAlchemy format:

```text
postgresql+psycopg://USER:PASSWORD@HOST/DATABASE?sslmode=require&channel_binding=require
```

### SECRET_KEY

Use a generated random value:

```bash
openssl rand -hex 32
```

### CORS_ORIGINS

```text
https://clothstore.pages.dev
```

### PYTHON_VERSION

```text
3.12.11
```

Do not commit these values.

## 7. Render Deploy Troubleshooting

The original deployment used Python 3.14 and Pydantic 2.10.4 dependencies attempted to build Rust code, which failed on Render.

The fix was:

1. Pin Python to `3.12.11`.
2. Add `runtime.txt` with `python-3.12.11`.
3. Add `.python-version` with `3.12.11`.
4. Add `PYTHON_VERSION=3.12.11` to Render.
5. Clear the Render build cache.
6. Deploy the latest commit.

After this fix, Render installed compatible prebuilt packages and the API started successfully.

## 8. Verify the Render API

After deployment, open:

- https://mahavir-cloth-api.onrender.com/health

Expected result:

```json
{"status":"ok"}
```

Open API documentation:

- https://mahavir-cloth-api.onrender.com/docs

Test admin login:

```bash
curl -X POST 'https://mahavir-cloth-api.onrender.com/api/v1/auth/login' \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@mahavir.local","password":"admin123"}'
```

Test staff login:

```bash
curl -X POST 'https://mahavir-cloth-api.onrender.com/api/v1/auth/login' \
  -H 'Content-Type: application/json' \
  -d '{"email":"staff@mahavir.local","password":"staff123"}'
```

## 9. Deploy React on Cloudflare Pages

Open:

- https://dash.cloudflare.com
- Account Workers & Pages page: https://dash.cloudflare.com/fd00d194c1e8f24c6c81400891ca36b1/workers-and-pages/create/pages

Authorize Cloudflare to access GitHub.

Select repository:

- `amolambhure/clothstore`

Configure:

- Framework preset: `React (Vite)`
- Production branch: `main`
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: `frontend`

An alternative root-directory strategy is:

- Build command: `cd frontend && npm run build`
- Build output: `frontend/dist`
- Root directory: `/`

The successful configuration used:

- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`

Cloudflare deploys the frontend to:

- https://clothstore.pages.dev

## 10. Connect Frontend to the Render API

The frontend production code detects the Cloudflare hostname and uses:

```text
https://mahavir-cloth-api.onrender.com/api/v1
```

The frontend fallback API base is:

```text
/api/v1
```

For local development, Vite proxies `/api` to:

```text
http://localhost:8000
```

The production behavior is controlled in `frontend/src/App.jsx`:

```javascript
const API = (import.meta.env.VITE_API_URL || (
  typeof window !== 'undefined' && window.location.hostname.endsWith('.pages.dev')
    ? 'https://mahavir-cloth-api.onrender.com/api/v1'
    : '/api/v1'
)).replace(/\/$/, '')
```

An optional production environment variable can be set in Cloudflare:

```text
VITE_API_URL=https://mahavir-cloth-api.onrender.com/api/v1
```

## 11. Redeploy Cloudflare

After pushing frontend changes:

```bash
cd '/Users/macbook/Desktop/cloth project'
git add frontend/src/App.jsx
git -c user.name='Mahavir Cloth' -c user.email='admin@mahavir.local' commit -m 'Connect Cloudflare frontend directly to Render API'
git push origin main
```

Cloudflare automatically rebuilds and deploys through GitHub integration.

Verify the latest bundle:

```bash
curl -sS https://clothstore.pages.dev/ | grep -o 'index-[^" ]*\.js' | head
```

## 12. Test the Live Application

Open:

- https://clothstore.pages.dev

Test administrator login:

- `admin@mahavir.local`
- `admin123`

Test staff login:

- `staff@mahavir.local`
- `staff123`

The staff role should see only:

- Purchases
- Sales

The administrator role should see:

- Dashboard
- Products
- Purchases
- Sales
- Customers
- Suppliers
- Payments
- Expenses
- Reports

## 13. Redeployment Procedure

### Redeploy backend

```bash
cd '/Users/macbook/Desktop/cloth project'
git add -A
git commit -m 'Update FastAPI backend'
git push origin main
```

Render automatically rebuilds when GitHub receives the commit.

To perform a manual clear-cache deployment:

1. Open https://dashboard.render.com.
2. Open `mahavir-cloth-api`.
3. Click `Manual Deploy`.
4. Choose `Clear build cache & deploy`.

### Redeploy frontend

```bash
cd '/Users/macbook/Desktop/cloth project'
git add -A
git commit -m 'Update React frontend'
git push origin main
```

Cloudflare automatically rebuilds the frontend.

## 14. Local Development

Backend:

```bash
cd '/Users/macbook/Desktop/cloth project'
.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend:

```bash
cd '/Users/macbook/Desktop/cloth project/frontend'
npm run dev
```

Open:

- Frontend: http://localhost:5173
- API: http://localhost:8000
- Swagger: http://localhost:8000/docs

## 15. Production Security Checklist

Before normal business use:

1. Change the administrator password.
2. Change the staff password.
3. Replace the default `SECRET_KEY`.
4. Restrict database access.
5. Configure Neon database backups.
6. Use HTTPS only.
7. Keep `.env` and credentials outside GitHub.
8. Create database snapshots before large updates.
9. Review user roles regularly.
10. Monitor Render logs and Neon usage.

## 16. Free Hosting Limitations

Render free services:

- May sleep after inactivity.
- May take approximately 50 seconds or more to wake.
- Use limited monthly compute.

Neon free database:

- Has storage and usage limits.
- Can pause compute after inactivity.
- Requires regular backups for important business data.

Cloudflare Pages:

- Hosts the frontend and static assets.
- Provides SSL and global CDN delivery.
- Does not host the Python API or PostgreSQL database.

## 17. Quick Verification Checklist

- GitHub repository shows the latest commit.
- Neon database contains application tables.
- Render API health endpoint returns `{"status":"ok"}`.
- Render API Swagger loads.
- Cloudflare site loads the login page.
- Administrator login returns the dashboard.
- Staff login shows only Sales and Purchases.
- API login works with both credentials.
- Frontend and API use HTTPS.

## 18. Main URLs

- Source: https://github.com/amolambhure/clothstore
- Website: https://clothstore.pages.dev
- API: https://mahavir-cloth-api.onrender.com
- Health: https://mahavir-cloth-api.onrender.com/health
- Swagger: https://mahavir-cloth-api.onrender.com/docs
- Neon: https://console.neon.tech
- Render: https://dashboard.render.com
- Cloudflare: https://dash.cloudflare.com
