"""Ljudi koji upravo slušaju muziku: traka "Ko trenutno sluša" na početnoj.

    docker compose exec backend python -m seed.live           # tridesetak ljudi pusti pjesmu upravo sada
    docker compose exec backend python -m seed.live --stay    # i nastavi: svakih par sekundi neko pusti pjesmu (Ctrl+C)

Traka prikazuje samo zadnjih 5 minuta (TTL tabele now_listening_by_user), pa ovo treba
pokrenuti neposredno prije demonstracije. seed.seed ga pokrene jednom, na kraju punjenja.

Svako puštanje ide istim putem kao klik na "Pusti" (services.play_song): istorija slušanja,
brojači, Neo4j LISTENED i fan-out pratiocima. Zato se baze i dalje slažu (seed.check).
"""
import random
import sys
import time
from datetime import datetime
from uuid import UUID

from app import services
from app.db import cassandra, neo4j, postgres
from app.repositories import neo4j_repo, postgres_repo

DEMO_USER = "amar"  # nekoliko ljudi koje on prati uvijek sluša; on sam ne, da mu istorija ostane čista
rng = random.Random()


def _people() -> tuple[list[UUID], list[UUID]]:
    """(koje DEMO_USER prati, svi ostali osim njega)"""
    demo = postgres_repo.user_by_username(DEMO_USER)
    with postgres.get_pool().connection() as conn:
        everyone = [r[0] for r in conn.execute("SELECT id FROM users WHERE username <> %s", (DEMO_USER,))]
    followed = {UUID(u["id"]) for u in neo4j_repo.following(demo["id"])} if demo else set()
    return [u for u in everyone if u in followed], [u for u in everyone if u not in followed]


def _favorite_songs(user_ids: list[UUID]) -> dict[UUID, str]:
    """Za svakog po jedna nasumična pjesma iz njegovog ukusa (lajkovao ili slušao)."""
    with neo4j.get_driver().session() as s:
        rows = s.run("""
            UNWIND $ids AS uid
            MATCH (:User {id: uid})-[:LIKED|LISTENED]->(song:Song)
            WITH uid, collect(song.id) AS songs
            RETURN uid, songs[toInteger(rand() * size(songs))] AS song_id""", ids=[str(u) for u in user_ids]).data()
    return {UUID(r["uid"]): r["song_id"] for r in rows}


def _play(user_id: UUID, song_id: str) -> str:
    user, song = postgres_repo.user_by_id(user_id), neo4j_repo.song(song_id)
    services.play_song(user, song)
    return f"{user['username']} sluša {song['title']} · {song['artist']}"


def simulate(count: int = 30) -> int:
    """`count` ljudi pusti pjesmu sada (do 5 njih su ljudi koje DEMO_USER prati). Vraća koliko ih je stvarno pustilo."""
    followed, others = _people()
    picked = rng.sample(followed, min(5, len(followed)))
    picked += rng.sample(others, min(max(count - len(picked), 0), len(others)))
    songs = _favorite_songs(picked)
    for user_id in picked:
        if user_id in songs:  # novi nalog bez ijedne pjesme se preskače
            _play(user_id, songs[user_id])
    return len(songs)


def stay() -> None:
    """Svakih 4–12 s neko pusti pjesmu, dok se ne prekine (Ctrl+C)."""
    followed, others = _people()
    print("Svakih par sekundi neko pusti pjesmu. Ctrl+C za kraj.", flush=True)
    try:
        while True:
            time.sleep(rng.uniform(4, 12))
            user_id = rng.choice(followed if followed and rng.random() < 0.3 else others)
            song_id = _favorite_songs([user_id]).get(user_id)
            if song_id:
                print(f"{datetime.now():%H:%M:%S}  {_play(user_id, song_id)}", flush=True)
    except KeyboardInterrupt:
        print("\nKraj.")


def main() -> None:
    cassandra.connect()
    neo4j.connect()
    postgres.connect()
    try:
        print(f"[OK] {simulate()} ljudi upravo sluša (vidi se 5 minuta)")
        if "--stay" in sys.argv:
            stay()
    finally:
        cassandra.close()
        neo4j.close()
        postgres.close()


if __name__ == "__main__":
    main()
