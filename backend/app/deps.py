"""Zajedničke zavisnosti endpointa: ko je prijavljen i da li traženo postoji (inače 404)."""
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer

from app.repositories import cassandra_repo, neo4j_repo, postgres_repo
from app.security import read_token


# tokenUrl: dugme "Authorize" u Swaggeru se prijavljuje preko ove adrese
_bearer = OAuth2PasswordBearer(tokenUrl="auth/login")


def get_current_user(token: Annotated[str, Depends(_bearer)]) -> dict:
    user_id = read_token(token)
    user = postgres_repo.user_by_id(user_id) if user_id else None
    if user is None:
        raise HTTPException(401, "Prijavi se ponovo", headers={"WWW-Authenticate": "Bearer"})
    return user


def get_user(username: str) -> dict:
    user = postgres_repo.user_by_username(username)
    if user is None:
        raise HTTPException(404, "Korisnik ne postoji")
    return user


def get_song(song_id: str) -> dict:
    song = neo4j_repo.song(song_id)
    if song is None:
        raise HTTPException(404, "Pjesma ne postoji")
    return song


def get_post_id(post_id: UUID) -> UUID:
    if post_id.version != 1 or not cassandra_repo.post_exists(post_id):  # timeuuid = verzija 1
        raise HTTPException(404, "Objava ne postoji")
    return post_id


CurrentUser = Annotated[dict, Depends(get_current_user)]
TargetUser = Annotated[dict, Depends(get_user)]
TargetSong = Annotated[dict, Depends(get_song)]
TargetPostId = Annotated[UUID, Depends(get_post_id)]
