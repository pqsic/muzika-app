"""Konekcija na PostgreSQL (korisnički nalozi).

Pool drži nekoliko konekcija, jer svaki zahtjev provjerava korisnika. Za svaki posao:
    with get_pool().connection() as conn:
        conn.execute("SELECT 1")
"""
import time

from psycopg.conninfo import make_conninfo
from psycopg_pool import ConnectionPool

from app.config import settings

_pool: ConnectionPool | None = None


def connect(retries: int = 20, delay: int = 3) -> None:
    global _pool
    conninfo = make_conninfo(
        host=settings.postgres_host,
        port=settings.postgres_port,
        dbname=settings.postgres_db,
        user=settings.postgres_user,
        password=settings.postgres_password,
    )
    for attempt in range(1, retries + 1):
        # check: prekinuta konekcija (npr. restart baze) se zamijeni novom
        pool = ConnectionPool(conninfo, min_size=1, max_size=10, open=False, check=ConnectionPool.check_connection)
        try:
            pool.open(wait=True, timeout=5)
            _pool = pool
            print("[OK] Postgres povezan", flush=True)
            return
        except Exception as e:
            pool.close()
            print(f"[..] Postgres nije spreman ({attempt}/{retries}): {e}", flush=True)
            time.sleep(delay)
    raise RuntimeError("Ne mogu se spojiti na Postgres")


def get_pool() -> ConnectionPool:
    if _pool is None:
        raise RuntimeError("Postgres nije povezan")
    return _pool


def close() -> None:
    if _pool:
        _pool.close()
