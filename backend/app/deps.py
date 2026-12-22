"""Zajedničke zavisnosti endpointa: ko je prijavljen i da li traženo postoji (inače 404)."""
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException

from app.repositories import cassandra_repo, neo4j_repo, postgres_repo


def get_current_user(
    x_user_id: Annotated[str, Header(description="PRIVREMENO, do prijave (faza 5): id ili username, npr. amar")],
) -> dict:
    """PRIVREMENO: vjeruje zaglavlju, bez provjere identiteta. U fazi 5 se ovdje čita JWT."""
    try:
        user = postgres_repo.user_by_id(UUID(x_user_id))
    except ValueError:
        user = postgres_repo.user_by_username(x_user_id)
    if user is None:
        raise HTTPException(401, "Nepoznat korisnik")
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
