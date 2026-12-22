"""Konekcija na Neo4j.

Driver je thread-safe i pravi se jednom; za svaki posao otvaramo kratku sesiju:
    with get_driver().session() as s:
        s.run("MATCH (u:User) RETURN count(u)")
"""
import time
from pathlib import Path

from neo4j import Driver, GraphDatabase

from app.config import settings

_driver: Driver | None = None


def connect(retries: int = 20, delay: int = 3) -> None:
    global _driver
    for attempt in range(1, retries + 1):
        try:
            _driver = GraphDatabase.driver(
                settings.neo4j_uri,
                auth=(settings.neo4j_user, settings.neo4j_password),
            )
            _driver.verify_connectivity()
            print("[OK] Neo4j povezan", flush=True)
            return
        except Exception as e:
            print(f"[..] Neo4j nije spreman ({attempt}/{retries}): {e}", flush=True)
            if _driver:
                _driver.close()
            time.sleep(delay)
    raise RuntimeError("Ne mogu se spojiti na Neo4j")


def init_schema() -> None:
    """Izvrši db/neo4j/schema.cypher (constraints/indeksi)."""
    path = Path(settings.db_schema_dir) / "neo4j" / "schema.cypher"
    if not path.exists():
        print(f"[!!] Nema Neo4j šeme na {path}, preskačem", flush=True)
        return
    statements = [s.strip() for s in path.read_text(encoding="utf-8").split(";") if s.strip()]
    with get_driver().session() as session:
        for stmt in statements:
            session.run(stmt)
    print(f"[OK] Neo4j šema primijenjena ({len(statements)} naredbi)", flush=True)


def get_driver() -> Driver:
    if _driver is None:
        raise RuntimeError("Neo4j nije povezan")
    return _driver


def close() -> None:
    if _driver:
        _driver.close()
