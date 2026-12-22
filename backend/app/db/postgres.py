"""Konekcija na PostgreSQL (korisnički nalozi).

Za fazu 1 je dovoljna jedna konekcija; za auth (faza 4) prelazimo na pool.
"""
import time

import psycopg

from app.config import settings

_conn: psycopg.Connection | None = None


def connect(retries: int = 20, delay: int = 3) -> None:
    global _conn
    for attempt in range(1, retries + 1):
        try:
            _conn = psycopg.connect(
                host=settings.postgres_host,
                port=settings.postgres_port,
                dbname=settings.postgres_db,
                user=settings.postgres_user,
                password=settings.postgres_password,
                autocommit=True,
            )
            print("[OK] Postgres povezan", flush=True)
            return
        except Exception as e:
            print(f"[..] Postgres nije spreman ({attempt}/{retries}): {e}", flush=True)
            time.sleep(delay)
    raise RuntimeError("Ne mogu se spojiti na Postgres")


def get_conn() -> psycopg.Connection:
    if _conn is None:
        raise RuntimeError("Postgres nije povezan")
    return _conn


def close() -> None:
    if _conn:
        _conn.close()
