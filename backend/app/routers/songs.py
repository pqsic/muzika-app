"""Pjesme: lajk, slušanje, katalog, pretraga i preporuke."""
import json
import urllib.request
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app import services
from app.deps import CurrentUser, TargetSong
from app.repositories import cassandra_repo, neo4j_repo
from app.schemas import FollowingSong, Preview, SearchResult, Song, SongDetails

router = APIRouter(tags=["pjesme"])


@router.get("/songs/{song_id}")
def get_song(me: CurrentUser, song: TargetSong) -> SongDetails:
    liked = cassandra_repo.liked_song_ids(me["id"], [song["id"]])
    return SongDetails(**song, liked_by_me=bool(liked), **cassandra_repo.song_stats(song["id"]))


@router.post("/songs/{song_id}/like", status_code=204)
def like(me: CurrentUser, song: TargetSong) -> None:
    services.like_song(me, song)


@router.delete("/songs/{song_id}/like", status_code=204)
def unlike(me: CurrentUser, song_id: str) -> None:
    services.unlike_song(me, song_id)


@router.post("/songs/{song_id}/play", status_code=204)
def play(me: CurrentUser, song: TargetSong) -> None:
    services.play_song(me, song)


@router.get("/songs/{song_id}/preview")
def preview(song: TargetSong) -> Preview:
    """Svjež link za 30 s isječak. Ne čuva se u bazi, jer Deezer link ističe za 15 min."""
    try:
        with urllib.request.urlopen(f"https://api.deezer.com/track/{song['id']}", timeout=12) as res:
            return Preview(preview_url=json.load(res).get("preview") or None)
    except (OSError, ValueError):
        raise HTTPException(502, "Deezer trenutno nije dostupan")


@router.get("/genres")
def genres() -> list[str]:
    return neo4j_repo.genres()


@router.get("/genres/{name}/songs")
def genre_songs(me: CurrentUser, name: str) -> list[Song]:
    songs = neo4j_repo.songs_by_genre(name)
    if not songs and name not in neo4j_repo.genres():
        raise HTTPException(404, "Žanr ne postoji")
    return services.with_my_likes(me, songs)


@router.get("/search")
def search(me: CurrentUser, q: Annotated[str, Query(max_length=100)]) -> SearchResult:
    found = neo4j_repo.search(q)
    return SearchResult(songs=services.with_my_likes(me, found["songs"]), artists=found["artists"], users=found["users"])


@router.get("/recommendations/songs")
def recommended(me: CurrentUser) -> list[Song]:
    """Pjesme koje vole ljudi sličnog ukusa. Novi korisnik dobija najpopularnije."""
    return services.with_my_likes(me, neo4j_repo.recommended_songs(me["id"]) or neo4j_repo.popular_songs())


@router.get("/recommendations/following")
def from_following(me: CurrentUser) -> list[FollowingSong]:
    """Pjesme koje vole ljudi koje pratim. Prazno ako ne pratim nikoga."""
    rows = neo4j_repo.songs_from_following(me["id"])
    reasons = [{k: r.pop(k) for k in ("people", "via")} for r in rows]
    return [FollowingSong(song=song, **why) for song, why in zip(services.with_my_likes(me, rows), reasons)]
