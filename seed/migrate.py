"""Dopuni tabele T14 (posts_by_id) i T15 (likes_by_post) iz podataka koji već postoje.

    docker compose exec backend python -m seed.migrate

Treba samo bazama napunjenim prije uvođenja tih tabela; poslije toga ih održava backend.
Može se pokrenuti više puta (upisi su upsert). Usput briše lajkove koji su ostali od
ranije obrisanih objava (prije T15 nije se moglo znati čiji su).
"""
from cassandra.concurrent import execute_concurrent_with_args

from app.db import cassandra, postgres


def main() -> None:
    cassandra.connect()
    postgres.connect()
    try:
        session = cassandra.get_session()

        def write(cql: str, rows: list[tuple]) -> None:
            execute_concurrent_with_args(session, session.prepare(cql), rows, concurrency=100, raise_on_first_error=True)

        with postgres.get_pool().connection() as conn:
            usernames = dict(conn.execute("SELECT id, username FROM users").fetchall())

        # Čita se cijela tabela: jednokratna migracija, ne upit iz aplikacije
        posts = [(r.post_id, r.author_id) for r in session.execute("SELECT author_id, post_id FROM posts_by_user")]
        write("INSERT INTO posts_by_id (post_id, author_id) VALUES (?, ?)", posts)
        existing = {post_id for post_id, _ in posts}

        likes = list(session.execute("SELECT user_id, post_id, liked_at FROM post_likes_by_user"))
        kept = [r for r in likes if r.post_id in existing and r.user_id in usernames]
        orphans = [r for r in likes if r.post_id not in existing]
        write("INSERT INTO likes_by_post (post_id, user_id, username, liked_at) VALUES (?, ?, ?, ?)",
              [(r.post_id, r.user_id, usernames[r.user_id], r.liked_at) for r in kept])
        write("DELETE FROM post_likes_by_user WHERE user_id = ? AND post_id = ?", [(r.user_id, r.post_id) for r in orphans])

        print(f"[OK] posts_by_id: {len(posts)} objava")
        print(f"[OK] likes_by_post: {len(kept)} lajkova, obrisano {len(orphans)} lajkova obrisanih objava")
    finally:
        cassandra.close()
        postgres.close()


if __name__ == "__main__":
    main()
