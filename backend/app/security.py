"""Lozinke (bcrypt) i tokeni (JWT)."""
import logging
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

import bcrypt
import jwt

from app.config import settings

ALGORITHM = "HS256"
TOKEN_LIFETIME = timedelta(days=7)

if settings.jwt_secret:
    _secret = settings.jwt_secret
else:
    _secret = secrets.token_hex(32)
    logging.getLogger("uvicorn.error").warning(
        "JWT_SECRET nije podešen u .env: koristim nasumičan, pa prijave prestaju da važe pri svakom restartu.")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


# Provjerava se kad korisnik ne postoji, da odgovor traje isto kao za pogrešnu lozinku
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        matches = bcrypt.checkpw(password.encode(), (password_hash or _DUMMY_HASH).encode())
    except ValueError:  # duže od 72 bajta ili neispravan hash
        return False
    return matches and password_hash is not None


def create_token(user_id: UUID) -> str:
    return jwt.encode({"sub": str(user_id), "exp": datetime.now(timezone.utc) + TOKEN_LIFETIME}, _secret, ALGORITHM)


def read_token(token: str) -> UUID | None:
    """Id korisnika, ili None ako je token istekao ili nije naš."""
    try:
        payload = jwt.decode(token, _secret, algorithms=[ALGORITHM], options={"require": ["sub", "exp"]})
        return UUID(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None
