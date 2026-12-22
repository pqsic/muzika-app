"""Registracija i prijava. Jedini endpointi koji ne traže token."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm

from app import services
from app.schemas import NewUser, Token
from app.security import create_token

router = APIRouter(prefix="/auth", tags=["prijava"])


@router.post("/register", status_code=201)
def register(body: NewUser) -> Token:
    """Napravi nalog i odmah prijavi korisnika."""
    try:
        user = services.register(body.username, body.email, body.password)
    except services.AlreadyTaken as e:
        raise HTTPException(409, str(e))
    return Token(access_token=create_token(user["id"]))


@router.post("/login")
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()]) -> Token:
    """Polje `username` prima username ili email."""
    user = services.login(form.username, form.password)
    if user is None:
        raise HTTPException(401, "Pogrešno korisničko ime ili lozinka", headers={"WWW-Authenticate": "Bearer"})
    return Token(access_token=create_token(user["id"]))
