from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, engine
from app.models import models
from app.api.routes import router

Base.metadata.create_all(bind=engine)


def seed_users():
    from sqlalchemy.orm import Session
    import hashlib
    db = Session(bind=engine)
    try:
        from app.models.models import User
        if not db.query(User).filter(User.email == "admin@mahavir.local").first():
            db.add(User(name="Administrator", email="admin@mahavir.local",
                        password_hash=hashlib.sha256("admin123".encode()).hexdigest(), role="admin", is_active=True))
        if not db.query(User).filter(User.email == "staff@mahavir.local").first():
            db.add(User(name="Billing Staff", email="staff@mahavir.local",
                        password_hash=hashlib.sha256("staff123".encode()).hexdigest(), role="staff", is_active=True))
        db.commit()
    finally:
        db.close()


seed_users()

app = FastAPI(title="Cloth Shop Billing API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router, prefix="/api/v1")


@app.get("/health")
def health():
    return {"status": "ok"}
