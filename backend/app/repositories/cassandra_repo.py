"""Upiti nad Cassandrom. Oznake T1–T15 su tabele iz db/cassandra/schema.cql.

Svako čitanje ide u jednu particiju (izuzetak: brojači za objave na ekranu, IN po ključu).
"""
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from uuid import UUID

from cassandra.concurrent import execute_concurrent_with_args
from cassandra.query import BatchStatement
from cassandra.util import datetime_from_uuid1, min_uuid_from_time, uuid_from_time

from app.db.cassandra import get_session

FEED_TTL = timedelta(days=30)
_SONG_COLUMNS = "song_id, song_title, artist_name"
_POST_COLUMNS = f"{_SONG_COLUMNS}, album_name, cover_url, genres, caption"
_FEED_INSERT = (f"INSERT INTO feed_by_user (user_id, post_id, author_id, author_name, {_POST_COLUMNS}) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) USING TTL ?")


@lru_cache(maxsize=None)
def _prepare(cql: str):
    """Isti upit se priprema samo jednom."""
    return get_session().prepare(cql)


def _run(cql: str, *params):
    return get_session().execute(_prepare(cql), params)


def _run_many(cql: str, rows: list[tuple]) -> None:
    """Isti upis za mnogo redova, paralelno (fan-out)."""
    if rows:
        execute_concurrent_with_args(get_session(), _prepare(cql), rows, concurrency=50, raise_on_first_error=True)


def _utc(value: datetime) -> datetime:
    """Drajver vraća UTC bez oznake zone; dodajemo je da JSON bude jednoznačan."""
    return value.replace(tzinfo=timezone.utc)


def time_of(timeuuid: UUID) -> datetime:
    return _utc(datetime_from_uuid1(timeuuid))


def _feed_start() -> UUID:
    """Najmanji timeuuid koji još smije biti u feedu."""
    return min_uuid_from_time((datetime.now(timezone.utc) - FEED_TTL).timestamp())


# ───────── lajk pjesme: T7, T8 + brojači ─────────

def add_song_like(user_id: UUID, song: dict, at: datetime) -> bool:
    """False ako je pjesma već lajkovana."""
    if not _run("INSERT INTO song_likes_by_user (user_id, song_id, liked_at) VALUES (?, ?, ?) IF NOT EXISTS",
                user_id, song["id"], at).was_applied:
        return False
    _run("""INSERT INTO liked_songs_by_user (user_id, liked_at, song_id, song_title, artist_name, cover_url)
            VALUES (?, ?, ?, ?, ?, ?)""", user_id, at, song["id"], song["title"], song["artist"], song["cover_url"])
    _count_song_like(user_id, song["id"], 1)
    return True


def remove_song_like(user_id: UUID, song_id: str) -> bool:
    """False ako lajka nema (npr. drugi od dva brza klika)."""
    row = _run("SELECT liked_at FROM song_likes_by_user WHERE user_id = ? AND song_id = ?", user_id, song_id).one()
    if row is None or not _run("DELETE FROM song_likes_by_user WHERE user_id = ? AND song_id = ? IF liked_at = ?",
                               user_id, song_id, row.liked_at).was_applied:
        return False
    _run("DELETE FROM liked_songs_by_user WHERE user_id = ? AND liked_at = ? AND song_id = ?",
         user_id, row.liked_at, song_id)
    _count_song_like(user_id, song_id, -1)
    return True


def _count_song_like(user_id: UUID, song_id: str, change: int) -> None:
    _run("UPDATE song_stats SET like_count = like_count + ? WHERE song_id = ?", change, song_id)
    _run("UPDATE user_stats SET like_count = like_count + ? WHERE user_id = ?", change, user_id)


def liked_song_ids(user_id: UUID, song_ids: list[str]) -> set[str]:
    """Q8: koje od ovih pjesama sam lajkovao"""
    if not song_ids:
        return set()
    rows = _run("SELECT song_id FROM song_likes_by_user WHERE user_id = ? AND song_id IN ?", user_id, song_ids)
    return {r.song_id for r in rows}


def liked_songs(user_id: UUID, limit: int) -> list[tuple]:
    """Q7: (red, vrijeme)"""
    rows = _run("SELECT * FROM liked_songs_by_user WHERE user_id = ? LIMIT ?", user_id, limit)
    return [(r, _utc(r.liked_at)) for r in rows]


# ───────── slušanje: T1, T9 + brojači ─────────

def add_play(user_id: UUID, song: dict, at: datetime) -> None:
    _run("""INSERT INTO listening_history_by_user
            (user_id, month, play_id, song_id, song_title, artist_name, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?)""",
         user_id, f"{at:%Y-%m}", uuid_from_time(at), song["id"], song["title"], song["artist"], song["cover_url"])
    _run("UPDATE song_stats SET play_count = play_count + 1 WHERE song_id = ?", song["id"])
    _run("UPDATE user_stats SET play_count = play_count + 1 WHERE user_id = ?", user_id)


def set_now_listening(friend: dict, song: dict, at: datetime, follower_ids: list[UUID]) -> None:
    """Fan-out: red ide svakom pratiocu i sam nestaje nakon 5 min (TTL tabele)."""
    _run_many(f"INSERT INTO now_listening_by_user (user_id, friend_id, friend_name, {_SONG_COLUMNS}, started_at) "
              "VALUES (?, ?, ?, ?, ?, ?, ?)",
              [(f, friend["id"], friend["username"], song["id"], song["title"], song["artist"], at) for f in follower_ids])


def now_listening(user_id: UUID) -> list[tuple]:
    """Q1: (red, vrijeme)"""
    rows = _run("SELECT * FROM now_listening_by_user WHERE user_id = ?", user_id)
    return [(r, _utc(r.started_at)) for r in rows]


HISTORY_MONTHS = 12  # koliko se mjeseci najviše ide unazad


def history(user_id: UUID, limit: int) -> list[tuple]:
    """Q9: mjesec po mjesec unazad dok se ne skupi `limit` redova (najviše HISTORY_MONTHS particija).
    Aktivan korisnik završi u prvoj ili drugoj; ko nije slušao mjesecima i dalje vidi staru istoriju. (red, vrijeme)"""
    month = datetime.now(timezone.utc).replace(day=1)
    rows = []
    for _ in range(HISTORY_MONTHS):
        rows += _run("SELECT * FROM listening_history_by_user WHERE user_id = ? AND month = ? LIMIT ?",
                     user_id, f"{month:%Y-%m}", limit - len(rows))
        if len(rows) >= limit:
            break
        month = (month - timedelta(days=1)).replace(day=1)  # prvi dan prethodnog mjeseca
    return [(r, time_of(r.play_id)) for r in rows]


# ───────── objave i feed: T2, T6 ─────────

def add_post(author: dict, song: dict, caption: str, at: datetime) -> UUID:
    """Logged batch: objava je i u T6 i u T14, ili ni u jednoj."""
    post_id = uuid_from_time(at)
    batch = BatchStatement()
    batch.add(_prepare(f"INSERT INTO posts_by_user (author_id, post_id, {_POST_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
              (author["id"], post_id, song["id"], song["title"], song["artist"], song["album"], song["cover_url"],
               set(song["genres"]), caption))
    batch.add(_prepare("INSERT INTO posts_by_id (post_id, author_id) VALUES (?, ?)"), (post_id, author["id"]))
    get_session().execute(batch)
    _run("UPDATE user_stats SET post_count = post_count + 1 WHERE user_id = ?", author["id"])
    return post_id


def _feed_row(reader_id: UUID, author: dict, post, now: datetime) -> tuple:
    ttl = int((time_of(post.post_id) + FEED_TTL - now).total_seconds())
    return (reader_id, post.post_id, author["id"], author["username"], post.song_id, post.song_title,
            post.artist_name, post.album_name, post.cover_url, post.genres, post.caption, ttl)


def fan_out_post(author: dict, post_id: UUID, reader_ids: list[UUID]) -> None:
    post = _run("SELECT * FROM posts_by_user WHERE author_id = ? AND post_id = ?", author["id"], post_id).one()
    now = datetime.now(timezone.utc)
    _run_many(_FEED_INSERT, [_feed_row(r, author, post, now) for r in reader_ids])


def remove_post(author_id: UUID, post_id: UUID) -> bool:
    """LWT nad T14 odlučuje: briše samo autor, i samo jednom (dva klika ne smanje brojač dvaput).
    Od tog trenutka post_exists() vraća False. False ako objava ne postoji ili nije njegova."""
    if not _run("DELETE FROM posts_by_id WHERE post_id = ? IF author_id = ?", post_id, author_id).was_applied:
        return False
    _run("DELETE FROM posts_by_user WHERE author_id = ? AND post_id = ?", author_id, post_id)
    _run("UPDATE user_stats SET post_count = post_count - 1 WHERE user_id = ?", author_id)
    return True


def remove_post_copies(post_id: UUID, reader_ids: list[UUID]) -> None:
    """Obrnut fan-out: kopije u feedovima, komentari, brojači i lajkovi.
    Iz T15 se zna ko je lajkovao, pa se brišu i njihovi redovi u T4 (particija po korisniku)."""
    likers = [r.user_id for r in _run("SELECT user_id FROM likes_by_post WHERE post_id = ?", post_id)]
    _run_many("DELETE FROM post_likes_by_user WHERE user_id = ? AND post_id = ?", [(u, post_id) for u in likers])
    _run("DELETE FROM likes_by_post WHERE post_id = ?", post_id)
    _run("DELETE FROM comments_by_post WHERE post_id = ?", post_id)
    _run("DELETE FROM post_stats WHERE post_id = ?", post_id)  # counter red se više ne koristi, pa smije
    _run_many("DELETE FROM feed_by_user WHERE user_id = ? AND post_id = ?", [(r, post_id) for r in reader_ids])


def backfill_feed(user_id: UUID, author: dict) -> None:
    """Zaprati: dopuni moj feed zadnjim objavama autora."""
    posts = _run("SELECT * FROM posts_by_user WHERE author_id = ? AND post_id > ? LIMIT 20", author["id"], _feed_start())
    now = datetime.now(timezone.utc)
    rows = [_feed_row(user_id, author, p, now) for p in posts]
    _run_many(_FEED_INSERT, [r for r in rows if r[-1] > 0])  # TTL 0 bi značio "nikad ne ističe"


def clean_feed(user_id: UUID, author_id: UUID) -> None:
    """Otprati: ukloni autora iz mog feeda i iz trake "Ko trenutno sluša"."""
    ids = [r.post_id for r in _run("SELECT post_id FROM posts_by_user WHERE author_id = ? AND post_id > ?",
                                   author_id, _feed_start())]
    _run_many("DELETE FROM feed_by_user WHERE user_id = ? AND post_id = ?", [(user_id, i) for i in ids])
    _run("DELETE FROM now_listening_by_user WHERE user_id = ? AND friend_id = ?", user_id, author_id)


def feed(user_id: UUID, limit: int, before: UUID | None) -> list:
    """Q2"""
    if before:
        return list(_run("SELECT * FROM feed_by_user WHERE user_id = ? AND post_id < ? LIMIT ?", user_id, before, limit))
    return list(_run("SELECT * FROM feed_by_user WHERE user_id = ? LIMIT ?", user_id, limit))


def posts_by_user(author_id: UUID, limit: int) -> list:
    """Q6"""
    return list(_run("SELECT * FROM posts_by_user WHERE author_id = ? LIMIT ?", author_id, limit))


# ───────── postojanje objave, lajk objave i komentari: T14, T3, T4, T15, T5 ─────────

def post_author(post_id: UUID) -> UUID | None:
    """Q14: autor objave, ili None ako objava ne postoji"""
    row = _run("SELECT author_id FROM posts_by_id WHERE post_id = ?", post_id).one()
    return row.author_id if row else None


def post_exists(post_id: UUID) -> bool:
    """Lajk ili komentar koji stigne baš dok se objava briše ostavi red bez objave. On se nigdje ne
    prikazuje, a objavu ne može "vratiti", jer se postojanje čita iz T14, u koji lajkovi ne pišu."""
    return post_author(post_id) is not None


def add_post_like(user: dict, post_id: UUID, at: datetime) -> None:
    """LWT u T4 sprečava dupli lajk; tek tada se upisuje T15 i brojač."""
    if _run("INSERT INTO post_likes_by_user (user_id, post_id, liked_at) VALUES (?, ?, ?) IF NOT EXISTS",
            user["id"], post_id, at).was_applied:
        _run("INSERT INTO likes_by_post (post_id, user_id, username, liked_at) VALUES (?, ?, ?, ?)",
             post_id, user["id"], user["username"], at)
        _run("UPDATE post_stats SET like_count = like_count + 1 WHERE post_id = ?", post_id)


def remove_post_like(user_id: UUID, post_id: UUID) -> None:
    if _run("DELETE FROM post_likes_by_user WHERE user_id = ? AND post_id = ? IF EXISTS", user_id, post_id).was_applied:
        _run("DELETE FROM likes_by_post WHERE post_id = ? AND user_id = ?", post_id, user_id)
        _run("UPDATE post_stats SET like_count = like_count - 1 WHERE post_id = ?", post_id)


def post_likers(post_id: UUID, limit: int) -> list:
    """Q15: ko je lajkovao objavu"""
    return list(_run("SELECT user_id, username FROM likes_by_post WHERE post_id = ? LIMIT ?", post_id, limit))


def liked_post_ids(user_id: UUID, post_ids: list[UUID]) -> set[UUID]:
    """Q4"""
    if not post_ids:
        return set()
    return {r.post_id for r in _run(
        "SELECT post_id FROM post_likes_by_user WHERE user_id = ? AND post_id IN ?", user_id, post_ids)}


def post_stats(post_ids: list[UUID]) -> dict[UUID, tuple[int, int]]:
    """Q3: post_id → (lajkovi, komentari)"""
    if not post_ids:
        return {}
    rows = _run("SELECT * FROM post_stats WHERE post_id IN ?", post_ids)
    return {r.post_id: (r.like_count or 0, r.comment_count or 0) for r in rows}


def add_comment(post_id: UUID, author: dict, text: str, at: datetime) -> UUID:
    comment_id = uuid_from_time(at)
    _run("INSERT INTO comments_by_post (post_id, comment_id, author_id, author_name, text) VALUES (?, ?, ?, ?, ?)",
         post_id, comment_id, author["id"], author["username"], text)
    _run("UPDATE post_stats SET comment_count = comment_count + 1 WHERE post_id = ?", post_id)
    return comment_id


def remove_comment(post_id: UUID, comment_id: UUID, only_author: UUID | None = None) -> bool:
    """LWT: brojač se smanji samo ako je red zaista obrisan (dva brza klika ne smanje ga dvaput).
    Uz `only_author` se briše samo ako je to njegov komentar."""
    if only_author is None:
        result = _run("DELETE FROM comments_by_post WHERE post_id = ? AND comment_id = ? IF EXISTS", post_id, comment_id)
    else:
        result = _run("DELETE FROM comments_by_post WHERE post_id = ? AND comment_id = ? IF author_id = ?",
                      post_id, comment_id, only_author)
    if not result.was_applied:
        return False
    _run("UPDATE post_stats SET comment_count = comment_count - 1 WHERE post_id = ?", post_id)
    return True


def comments(post_id: UUID, limit: int, before: UUID | None = None) -> list:
    """Q5: najnovijih `limit` (ili starijih od `before`), vraćeni od najstarijeg ka najnovijem.
    ORDER BY DESC čita particiju od kraja, pa je i hiljaditi komentar jednako brz."""
    if before:
        rows = _run("SELECT * FROM comments_by_post WHERE post_id = ? AND comment_id < ? ORDER BY comment_id DESC LIMIT ?",
                    post_id, before, limit)
    else:
        rows = _run("SELECT * FROM comments_by_post WHERE post_id = ? ORDER BY comment_id DESC LIMIT ?", post_id, limit)
    return list(rows)[::-1]


# ───────── brojači: T10, T11 ─────────

def user_stats(user_id: UUID) -> dict:
    """Q10"""
    row = _run("SELECT like_count, play_count, post_count FROM user_stats WHERE user_id = ?", user_id).one()
    return {k: v or 0 for k, v in row._asdict().items()} if row else {"like_count": 0, "play_count": 0, "post_count": 0}


def song_stats(song_id: str) -> dict:
    """Q11"""
    row = _run("SELECT like_count, play_count FROM song_stats WHERE song_id = ?", song_id).one()
    return {k: v or 0 for k, v in row._asdict().items()} if row else {"like_count": 0, "play_count": 0}


# ───────── plej-liste: T12, T13 ─────────

def add_playlist(owner: dict, name: str, at: datetime) -> UUID:
    """Logged batch: lista se pojavi u obje tabele ili ni u jednoj."""
    playlist_id = uuid_from_time(at)
    batch = BatchStatement()
    batch.add(_prepare("INSERT INTO playlists_by_user (user_id, playlist_id, name) VALUES (?, ?, ?)"),
              (owner["id"], playlist_id, name))
    batch.add(_prepare("INSERT INTO songs_by_playlist (playlist_id, name, owner_id, owner_name) VALUES (?, ?, ?, ?)"),
              (playlist_id, name, owner["id"], owner["username"]))
    get_session().execute(batch)
    return playlist_id


def remove_playlist(owner_id: UUID, playlist_id: UUID) -> bool:
    """False ako lista ne postoji ili nije njegova (vlasnik je dio ključa)."""
    if not _run("DELETE FROM playlists_by_user WHERE user_id = ? AND playlist_id = ? IF EXISTS",
                owner_id, playlist_id).was_applied:
        return False
    _run("DELETE FROM songs_by_playlist WHERE playlist_id = ?", playlist_id)
    return True


def playlists(user_id: UUID, limit: int) -> list:
    """Q12"""
    return list(_run("SELECT * FROM playlists_by_user WHERE user_id = ? LIMIT ?", user_id, limit))


def playlist_rows(playlist_ids: list[UUID]) -> list[list]:
    """Q13 za više lista: po jedna particija, paralelno. Prazna lista ima jedan red bez pjesme (samo static)."""
    if not playlist_ids:
        return []
    results = execute_concurrent_with_args(
        get_session(), _prepare("SELECT * FROM songs_by_playlist WHERE playlist_id = ?"),
        [(i,) for i in playlist_ids], raise_on_first_error=True)
    return [list(r.result_or_exc) for r in results]


def playlist_songs(rows: list) -> list:
    """Redovi sa pjesmama, redom kojim su dodate."""
    return sorted((r for r in rows if r.song_id is not None), key=lambda r: (r.added_at, r.song_id))


def add_playlist_song(owner_id: UUID, playlist_id: UUID, song: dict, at: datetime) -> bool:
    """IF nad static kolonom: upiše se samo ako lista (još) postoji i njegova je."""
    return _run("""UPDATE songs_by_playlist
                   SET song_title = ?, artist_name = ?, album_name = ?, cover_url = ?, added_at = ?
                   WHERE playlist_id = ? AND song_id = ? IF owner_id = ?""",
                song["title"], song["artist"], song["album"], song["cover_url"], at,
                playlist_id, song["id"], owner_id).was_applied


def remove_playlist_song(owner_id: UUID, playlist_id: UUID, song_id: str) -> bool:
    return _run("DELETE FROM songs_by_playlist WHERE playlist_id = ? AND song_id = ? IF owner_id = ?",
                playlist_id, song_id, owner_id).was_applied
