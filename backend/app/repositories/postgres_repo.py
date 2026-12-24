"""Upiti nad Postgresom: nalozi i profili."""
from uuid import UUID

from psycopg.rows import dict_row

from app.db.postgres import get_pool

_FIELDS = "id, username, display_name, bio"  # password_hash namjerno nije ovdje


def _one(query: str, *params) -> dict | None:
    if any(isinstance(p, str) and "\0" in p for p in params):
        return None  # Postgres ne prima nul-znak u tekstu, pa takav red ne može ni postojati
    with get_pool().connection() as conn, conn.cursor(row_factory=dict_row) as cur:
        return cur.execute(query, params).fetchone()


def user_by_id(user_id: UUID) -> dict | None:
    return _one(f"SELECT {_FIELDS} FROM users WHERE id = %s", user_id)


def user_by_username(username: str) -> dict | None:
    return _one(f"SELECT {_FIELDS} FROM users WHERE username = %s", username)


def login_row(username_or_email: str) -> dict | None:
    """Jedini upit koji čita hash lozinke. Username ne može sadržati @, pa nema zabune."""
    column = "email" if "@" in username_or_email else "username"
    return _one(f"SELECT {_FIELDS}, password_hash FROM users WHERE {column} = %s", username_or_email)


def update_profile(user_id: UUID, display_name: str | None, bio: str | None) -> dict | None:
    return _one(f"UPDATE users SET display_name = %s, bio = %s WHERE id = %s RETURNING {_FIELDS}",
                display_name, bio, user_id)


def add_user(user_id: UUID, username: str, email: str, password_hash: str) -> dict:
    """Baca psycopg.errors.UniqueViolation ako username ili email već postoji."""
    return _one(f"INSERT INTO users (id, username, email, password_hash) VALUES (%s, %s, %s, %s) RETURNING {_FIELDS}",
                user_id, username, email, password_hash)
