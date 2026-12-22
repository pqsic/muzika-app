"""Plej-liste. Svako prijavljen može da ih vidi, a mijenja ih samo vlasnik (inače 404)."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app import services
from app.deps import CurrentUser, TargetSong, TargetUser
from app.repositories import neo4j_repo
from app.schemas import NewPlaylist, Playlist, PlaylistSummary, Song

router = APIRouter(tags=["plej-liste"])


def _found(ok) -> None:
    if not ok:
        raise HTTPException(404, "Plej-lista ne postoji")


def _timeuuid(playlist_id: UUID) -> UUID:
    _found(playlist_id.version == 1)
    return playlist_id


PlaylistId = Annotated[UUID, Depends(_timeuuid)]


@router.get("/users/{username}/playlists")
def playlists(user: TargetUser, song_id: str | None = None) -> list[PlaylistSummary]:
    """Uz `song_id` svaka lista kaže i da li već sadrži tu pjesmu."""
    return services.playlists(user, song_id)


@router.post("/playlists", status_code=201)
def create(me: CurrentUser, body: NewPlaylist) -> PlaylistSummary:
    try:
        return services.create_playlist(me, body.name)
    except services.LimitReached as e:
        raise HTTPException(409, str(e))


@router.get("/playlists/{playlist_id}")
def get_playlist(me: CurrentUser, playlist_id: PlaylistId) -> Playlist:
    playlist = services.playlist(me, playlist_id)
    _found(playlist)
    return playlist


@router.delete("/playlists/{playlist_id}", status_code=204)
def delete(me: CurrentUser, playlist_id: PlaylistId) -> None:
    _found(services.delete_playlist(me, playlist_id))


@router.post("/playlists/{playlist_id}/songs/{song_id}", status_code=204)
def add_song(me: CurrentUser, playlist_id: PlaylistId, song: TargetSong) -> None:
    try:
        _found(services.add_to_playlist(me, playlist_id, song))
    except services.LimitReached as e:
        raise HTTPException(409, str(e))


@router.delete("/playlists/{playlist_id}/songs/{song_id}", status_code=204)
def remove_song(me: CurrentUser, playlist_id: PlaylistId, song_id: str) -> None:
    _found(services.remove_from_playlist(me, playlist_id, song_id))


@router.get("/playlists/{playlist_id}/recommendations")
def recommendations(me: CurrentUser, playlist_id: PlaylistId) -> list[Song]:
    """Pjesme koje su u drugim plej-listama zajedno sa pjesmama iz ove."""
    return services.with_my_likes(me, neo4j_repo.songs_for_playlist(playlist_id))
