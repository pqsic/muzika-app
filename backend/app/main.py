from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.db import cassandra, neo4j, postgres
from app.routers import posts, songs, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── pri pokretanju: otvori konekcije ──
    cassandra.connect()
    neo4j.connect()
    neo4j.init_schema()
    postgres.connect()
    yield
    # ── pri gašenju: zatvori konekcije ──
    cassandra.close()
    neo4j.close()
    postgres.close()


app = FastAPI(title="Music App API", version="0.1.0", lifespan=lifespan)

for module in (posts, songs, users):
    app.include_router(module.router)


@app.get("/")
def root():
    return {"app": "Music App API", "docs": "/docs", "health": "/health"}


@app.get("/health")
def health():
    """Provjera da je backend povezan sa sve tri baze."""
    result: dict[str, str] = {}

    try:
        row = cassandra.get_session().execute("SELECT release_version FROM system.local").one()
        result["cassandra"] = f"ok (v{row.release_version})"
    except Exception as e:
        result["cassandra"] = f"error: {e}"

    try:
        with neo4j.get_driver().session() as s:
            version = s.run(
                "CALL dbms.components() YIELD versions RETURN versions[0] AS v"
            ).single()["v"]
        result["neo4j"] = f"ok (v{version})"
    except Exception as e:
        result["neo4j"] = f"error: {e}"

    try:
        version = postgres.get_conn().execute("SHOW server_version").fetchone()[0]
        result["postgres"] = f"ok (v{version})"
    except Exception as e:
        result["postgres"] = f"error: {e}"

    return result
