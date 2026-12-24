"""Akcije koje spajaju više baza.

Pravilo za upis u dvije baze: prvo izvor istine,
pa kopija. Ako kopija ne uspije ni iz trećeg pokušaja, greška ide u log, a korisnik
dobija uspjeh, jer je izvor istine upisan.
"""
import logging
import time
from collections.abc import Callable
from datetime import datetime, timezone
from uuid import UUID, uuid4

from psycopg.errors import UniqueViolation

from app.repositories import cassandra_repo as cassandra
from app.repositories import neo4j_repo as neo4j
from app.repositories import postgres_repo as postgres
from app.schemas import NowListening, Playlist, PlaylistSummary, Post, Song, SongEvent, User
from app.security import hash_password, verify_password

log = logging.getLogger("uvicorn.error")


def now() -> datetime:
    """Cassandra timestamp čuva milisekunde, pa i mi: isto vrijeme mora biti u T7 i T8."""
    t = datetime.now(timezone.utc)
    return t.replace(microsecond=t.microsecond // 1000 * 1000)


def write_copy(what: str, write: Callable[[], None], attempts: int = 3) -> None:
    for attempt in range(1, attempts + 1):
        try:
            return write()
        except Exception:
            if attempt == attempts:
                log.exception("Kopija nije upisana: %s", what)
            else:
                time.sleep(0.2 * attempt)


# ───────── nalog ─────────

class AlreadyTaken(Exception):
    pass


def register(username: str, email: str, password: str) -> dict:
    try:
        user = postgres.add_user(uuid4(), username, email, hash_password(password))
    except UniqueViolation as e:
        email_taken = "email" in (e.diag.constraint_name or "")
        raise AlreadyTaken("Email je već zauzet" if email_taken else "Korisničko ime je već zauzeto") from None
    write_copy(f"User {user['id']}", lambda: neo4j.save_user(user))
    return user


def login(username_or_email: str, password: str) -> dict | None:
    """None ako podaci nisu ispravni (namjerno se ne kaže šta od ta dva)."""
    row = postgres.login_row(username_or_email.strip().lower())
    if not verify_password(password, row and row["password_hash"]):
        return None
    # Samopopravka: ako čvor pri registraciji nije upisan, svaki MATCH (u:User) bi tiho ne radio ništa
    write_copy(f"User {row['id']}", lambda: neo4j.save_user(row))
    return row


def update_profile(me: dict, display_name: str | None, bio: str | None) -> dict:
    """Bio postoji samo u Postgresu; display_name se kopira u Neo4j, jer se po njemu pretražuje."""
    user = postgres.update_profile(me["id"], display_name, bio)
    write_copy(f"User {user['id']}", lambda: neo4j.save_user(user))
    return user


# ───────── upisi ─────────

def like_song(me: dict, song: dict) -> None:
    at = now()
    if cassandra.add_song_like(me["id"], song, at):
        write_copy(f"LIKED {me['id']} {song['id']}", lambda: neo4j.add_like(me["id"], song["id"], at))


def unlike_song(me: dict, song_id: str) -> None:
    if cassandra.remove_song_like(me["id"], song_id):
        write_copy(f"unlike {me['id']} {song_id}", lambda: neo4j.remove_like(me["id"], song_id))


def play_song(me: dict, song: dict) -> None:
    at = now()
    cassandra.add_play(me["id"], song, at)
    write_copy(f"LISTENED {me['id']} {song['id']}", lambda: neo4j.add_listen(me["id"], song["id"], at))
    write_copy(f"now_listening {me['id']}",
               lambda: cassandra.set_now_listening(me, song, at, neo4j.follower_ids(me["id"])))


def create_post(me: dict, song: dict, caption: str) -> Post:
    post_id = cassandra.add_post(me, song, caption, now())
    # Autor je prvi na listi: svoju objavu vidi u svom feedu
    write_copy(f"feed {post_id}",
               lambda: cassandra.fan_out_post(me, post_id, [me["id"], *neo4j.follower_ids(me["id"])]))
    return Post(id=post_id, author=User(**_user(me)), song=with_my_likes(me, [song])[0], caption=caption,
                created_at=cassandra.time_of(post_id))


def delete_post(me: dict, post_id: UUID) -> bool:
    if not cassandra.remove_post(me["id"], post_id):
        return False
    write_copy(f"brisanje objave {post_id}",
               lambda: cassandra.remove_post_copies(post_id, [me["id"], *neo4j.follower_ids(me["id"])]))
    return True


def delete_comment(me: dict, post_id: UUID, comment_id: UUID) -> bool:
    """Svoj komentar, ili bilo koji na svojoj objavi. False ako ne postoji ili nemam pravo."""
    if cassandra.post_author(post_id) == me["id"]:
        return cassandra.remove_comment(post_id, comment_id)
    return cassandra.remove_comment(post_id, comment_id, only_author=me["id"])


def follow(me: dict, other: dict) -> None:
    # Ovdje je Neo4j izvor istine, pa veza ne smije tiho izostati. Ako čvor User fali
    # (upis pri registraciji nije uspio), napravi se iz Postgresa i praćenje se ponovi.
    if not neo4j.follow(me["id"], other["id"]):
        log.warning("Fali čvor User za praćenje %s → %s, pravim ga iz Postgresa", me["id"], other["id"])
        neo4j.save_user(me)
        neo4j.save_user(other)
        if not neo4j.follow(me["id"], other["id"]):
            raise RuntimeError(f"Veza FOLLOWS {me['id']} → {other['id']} nije upisana")
    write_copy(f"dopuna feeda {me['id']} ← {other['id']}", lambda: cassandra.backfill_feed(me["id"], other))


def unfollow(me: dict, other: dict) -> None:
    neo4j.unfollow(me["id"], other["id"])
    write_copy(f"čišćenje feeda {me['id']} ← {other['id']}", lambda: cassandra.clean_feed(me["id"], other["id"]))


# ───────── plej-liste ─────────

MAX_PLAYLISTS = 50
MAX_PLAYLIST_SONGS = 200  # particija ostaje mala, pa se čita cijela i sortira ovdje


class LimitReached(Exception):
    pass


def create_playlist(me: dict, name: str) -> PlaylistSummary:
    if len(cassandra.playlists(me["id"], MAX_PLAYLISTS)) == MAX_PLAYLISTS:
        raise LimitReached(f"Možeš imati najviše {MAX_PLAYLISTS} plej-listi")
    playlist_id = cassandra.add_playlist(me, name, now())
    write_copy(f"Playlist {playlist_id}", lambda: neo4j.save_playlist(me["id"], playlist_id, name))
    return PlaylistSummary(id=playlist_id, name=name, song_count=0, covers=[])


def delete_playlist(me: dict, playlist_id: UUID) -> bool:
    if not cassandra.remove_playlist(me["id"], playlist_id):
        return False
    write_copy(f"brisanje Playlist {playlist_id}", lambda: neo4j.remove_playlist(playlist_id))
    return True


def add_to_playlist(me: dict, playlist_id: UUID, song: dict) -> bool:
    """False ako lista ne postoji ili nije moja."""
    rows = cassandra.playlist_rows([playlist_id])[0]
    if not rows or rows[0].owner_id != me["id"]:
        return False
    songs = cassandra.playlist_songs(rows)
    if any(r.song_id == song["id"] for r in songs):
        return True  # već je tu; ne mijenjaj joj mjesto
    if len(songs) >= MAX_PLAYLIST_SONGS:
        raise LimitReached(f"Plej-lista može imati najviše {MAX_PLAYLIST_SONGS} pjesama")
    if not cassandra.add_playlist_song(me["id"], playlist_id, song, now()):
        return False  # obrisana u međuvremenu
    write_copy(f"CONTAINS {playlist_id} {song['id']}", lambda: neo4j.add_playlist_song(playlist_id, song["id"]))
    return True


def remove_from_playlist(me: dict, playlist_id: UUID, song_id: str) -> bool:
    if not cassandra.remove_playlist_song(me["id"], playlist_id, song_id):
        return False
    write_copy(f"uklanjanje CONTAINS {playlist_id} {song_id}", lambda: neo4j.remove_playlist_song(playlist_id, song_id))
    return True


def playlists(user: dict, song_id: str | None) -> list[PlaylistSummary]:
    lists = cassandra.playlists(user["id"], MAX_PLAYLISTS)
    result = []
    for p, rows in zip(lists, cassandra.playlist_rows([p.playlist_id for p in lists])):
        songs = cassandra.playlist_songs(rows)
        result.append(PlaylistSummary(id=p.playlist_id, name=p.name, song_count=len(songs),
                                      covers=[r.cover_url for r in songs if r.cover_url][:4],
                                      contains_song=any(r.song_id == song_id for r in songs)))
    return result


def playlist(me: dict, playlist_id: UUID) -> Playlist | None:
    rows = cassandra.playlist_rows([playlist_id])[0]
    if not rows or rows[0].owner_id is None:
        return None
    songs = [_row_song(r) for r in cassandra.playlist_songs(rows)]
    liked = cassandra.liked_song_ids(me["id"], [s.id for s in songs])
    for s in songs:
        s.liked_by_me = s.id in liked
    return Playlist(id=playlist_id, name=rows[0].name, songs=songs,
                    owner=User(id=rows[0].owner_id, username=rows[0].owner_name))


# ───────── čitanja ─────────

def _user(u: dict) -> dict:
    return {"id": u["id"], "username": u["username"]}


def _row_song(row) -> Song:
    """Pjesma iz Cassandra reda (kolone su prekopirane iz kataloga)."""
    return Song(id=row.song_id, title=row.song_title, artist=row.artist_name, album=getattr(row, "album_name", None),
                cover_url=getattr(row, "cover_url", None), genres=sorted(getattr(row, "genres", None) or []))


def with_my_likes(me: dict, songs: list[dict]) -> list[Song]:
    liked = cassandra.liked_song_ids(me["id"], [s["id"] for s in songs])
    return [Song(**s, liked_by_me=s["id"] in liked) for s in songs]


def song_events(me: dict, rows: list[tuple]) -> list[SongEvent]:
    liked = cassandra.liked_song_ids(me["id"], list({r.song_id for r, _ in rows}))
    events = [SongEvent(song=_row_song(r), when=when) for r, when in rows]
    for e in events:
        e.song.liked_by_me = e.song.id in liked
    return events


def posts(me: dict, rows: list, author: dict | None = None) -> list[Post]:
    """Feed redovi imaju autora u sebi; za posts_by_user se šalje `author`."""
    ids = [r.post_id for r in rows]
    stats, liked = cassandra.post_stats(ids), cassandra.liked_post_ids(me["id"], ids)
    liked_songs = cassandra.liked_song_ids(me["id"], list({r.song_id for r in rows}))
    result = []
    for r in rows:
        likes, comments = stats.get(r.post_id, (0, 0))
        user = _user(author) if author else {"id": r.author_id, "username": r.author_name}
        song = _row_song(r)
        song.liked_by_me = song.id in liked_songs
        result.append(Post(id=r.post_id, author=User(**user), song=song, caption=r.caption or "",
                           created_at=cassandra.time_of(r.post_id), like_count=likes, comment_count=comments,
                           liked_by_me=r.post_id in liked))
    return result


def now_listening(me: dict) -> list[NowListening]:
    """Cassandra zna ko sluša SADA (TTL 5 min), a Neo4j kad su ostali zadnji put slušali."""
    active = sorted(cassandra.now_listening(me["id"]), key=lambda x: x[1], reverse=True)
    result = [NowListening(friend=User(id=r.friend_id, username=r.friend_name), song=_row_song(r), last_seen=at)
              for r, at in active]
    seen = {r.friend_id for r, _ in active}
    result += [NowListening(friend=User(id=f["id"], username=f["username"]), song=None, last_seen=f["last_at"])
               for f in neo4j.friends_last_seen(me["id"]) if f["id"] not in seen]
    return result[:20]
