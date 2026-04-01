"""
Database connection abstraction.

Set DATABASE_URL in backend/.env to connect to any PostgreSQL provider:

  # Google Cloud SQL (public IP)
  DATABASE_URL=postgresql://user:password@EXTERNAL_IP:5432/fundtracker

  # Google Cloud SQL (Auth Proxy on localhost)
  DATABASE_URL=postgresql://user:password@127.0.0.1:5432/fundtracker

  # Supabase
  DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT].supabase.co:5432/postgres

  # Railway
  DATABASE_URL=postgresql://postgres:[PASSWORD]@[HOST].railway.app:5432/railway

  # Neon
  DATABASE_URL=postgresql://[USER]:[PASSWORD]@[HOST].neon.tech/fundtracker?sslmode=require

  # Local PostgreSQL
  DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fundtracker

If DATABASE_URL is not set, falls back to a local SQLite file (investments.db).

To install the PostgreSQL driver:
  pip install psycopg2-binary
"""

import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

DATABASE_URL = os.environ.get("DATABASE_URL", "")

if DATABASE_URL:
    # PostgreSQL — disable certificate verification for Cloud SQL public IP / proxies
    connect_args = {}
    if DATABASE_URL.startswith("postgresql"):
        connect_args = {"sslmode": "require"} if "sslmode" not in DATABASE_URL else {}
    engine = create_engine(
        DATABASE_URL,
        pool_size=10,
        max_overflow=5,
        pool_recycle=300,
        connect_args=connect_args,
    )
    DB_BACKEND = "postgresql"
else:
    _db_path = Path(__file__).parent / "investments.db"
    engine = create_engine(
        f"sqlite:///{_db_path}",
        connect_args={"check_same_thread": False},
    )
    DB_BACKEND = "sqlite"

SessionLocal = sessionmaker(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
