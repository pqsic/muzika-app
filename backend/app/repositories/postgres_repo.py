"""Upiti nad Postgresom: nalozi i profili."""
from uuid import UUID

from psycopg.rows import dict_row

from app.db.postgres import get_conn

_FIELDS = "id, username, display_name, bio"


def _one(where: str, value) -> dict | None:
    with get_conn().cursor(row_factory=dict_row) as cur:
        return cur.execute(f"SELECT {_FIELDS} FROM users WHERE {where} = %s", (value,)).fetchone()


def user_by_id(user_id: UUID) -> dict | None:
    return _one("id", user_id)


def user_by_username(username: str) -> dict | None:
    return _one("username", username)
