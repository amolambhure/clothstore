# Cloth Billing API

- FastAPI REST API using SQLAlchemy 2, Pydantic 2, Alembic, and PostgreSQL.
- SQLite is supported for local development and tests.
- Preserve accounting and stock transactions with database transactions.
- Use API prefixes under `/api/v1` and return Pydantic schemas.
- Never bypass stock validation or payment balance updates.
