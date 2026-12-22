"""Konekcija na Cassandru.

Session je "skup" objekat (drži pool konekcija ka klasteru), pa se pravi
JEDNOM pri pokretanju aplikacije i dijeli između svih zahtjeva.
"""
import time

from cassandra.cluster import Cluster, Session

from app.config import settings

# Python 3.12+ nema modul asyncore, pa drajveru eksplicitno dajemo
# asyncio reaktor (libev ako je dostupan je brži, ali traži kompajliranje).
try:
    from cassandra.io.libevreactor import LibevConnection as _ConnectionClass
except Exception:  # pragma: no cover
    from cassandra.io.asyncioreactor import AsyncioConnection as _ConnectionClass

_cluster: Cluster | None = None
_session: Session | None = None


def connect(retries: int = 20, delay: int = 5) -> None:
    """Spoji se na Cassandru, uz ponovne pokušaje dok se baza ne podigne."""
    global _cluster, _session
    for attempt in range(1, retries + 1):
        try:
            _cluster = Cluster(
                [settings.cassandra_host],
                port=settings.cassandra_port,
                connection_class=_ConnectionClass,
                protocol_version=5,
            )
            _session = _cluster.connect(settings.cassandra_keyspace)
            print("[OK] Cassandra povezana", flush=True)
            return
        except Exception as e:
            print(f"[..] Cassandra nije spremna ({attempt}/{retries}): {e}", flush=True)
            if _cluster:
                _cluster.shutdown()
            time.sleep(delay)
    raise RuntimeError("Ne mogu se spojiti na Cassandru")


def get_session() -> Session:
    if _session is None:
        raise RuntimeError("Cassandra nije povezana")
    return _session


def close() -> None:
    if _cluster:
        _cluster.shutdown()
