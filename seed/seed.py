"""Napuni sve tri baze testnim podacima iz seed/catalog.json.

    docker compose exec backend python -m seed.seed           # samo ako su baze prazne
    docker compose exec backend python -m seed.seed --reset   # OBRIŠE SVE pa napuni ponovo
    docker compose exec backend python -m seed.seed --playlists  # samo dodaj plej-liste u već napunjene baze

Ideja: svaki korisnik ima glavni i sporedni žanr. Zato slični korisnici stvarno
postoje, pa preporuke (N3, N4) imaju smisla. Sa nasumičnim lajkovima ne bi imale.

Prvo se u memoriji naprave događaji (praćenja, lajkovi, slušanja, objave), a onda
se IZ ISTIH događaja pune i Cassandra i Neo4j, pa se baze slažu.
Svi nalozi imaju lozinku "muzika123". Generator je fiksan: isti ID-jevi kod svih.
"""
import json
import random
import sys
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import bcrypt
from cassandra.concurrent import execute_concurrent_with_args
from cassandra.util import uuid_from_time

from app.db import cassandra, neo4j, postgres
from seed import live

PASSWORD = "muzika123"
FEED_DAYS = 30
NOW = datetime.now(timezone.utc).replace(microsecond=0)
rng = random.Random(42)

# (username, glavni žanr, sporedni žanr): korisnici iz mockupa
KNOWN = [
    ("amar", "Rock", "Indie"), ("haris", "Rock", "Hip-hop"), ("ena", "Indie", "Pop"),
    ("tarik", "Rock", "Sevdah"), ("lejla", "Indie", "Rock"), ("selma", "Pop", "Elektronika"),
    ("damir", "Rock", "Pop"),
]
NAMES = """adnan aida ajla alen alma amina amra anel armin azra belma benjamin dalila denis dino
dragan dzenan edin elma elvir emina emir enes faris filip goran hana hamza igor ilma irfan irma ivan
ivana jasmin jelena jovana kemal kenan lamija luka maja marko mia mirela mirza muamer nadja naida
nejra nermin nikola nina omar petra sanela sara sead semir senad stefan tamara tea tijana uros vedad
vedran vesna zana zlatan""".split()
SUFFIXES = ["", "_ns", "99", "_sa", "01", "_music"]
GENRE_WEIGHTS = {"Rock": 18, "Pop": 18, "Hip-hop": 14, "Elektronika": 13, "Indie": 13, "Sevdah": 10, "Jazz": 8, "Klasika": 8}
CAPTIONS = [
    "Ovo slušam cijelo jutro.", "Savršeno za kišno popodne.", "Stara ljubav ne zaboravlja se.",
    "Za trening, glasno!", "Kako sam ovo tek sad otkrio?", "Vraća me u srednju školu.",
    "Noćna vožnja i ovo.", "Preporuka dana.", "Ne mogu prestati.", "Tekst je pogodio pravo u centar.", "",
]
COMMENTS = ["Klasik!", "Ovo je predobro", "Hvala na preporuci", "Slušam upravo", "Najbolja njihova pjesma",
            "Nisam znao za ovu", "Uvijek paše", "Ide u plej-listu"]

TABLES = ["now_listening_by_user", "feed_by_user", "post_stats", "post_likes_by_user", "likes_by_post", "comments_by_post",
          "posts_by_user", "posts_by_id", "liked_songs_by_user", "song_likes_by_user", "listening_history_by_user",
          "user_stats", "song_stats", "playlists_by_user", "songs_by_playlist"]
PLAYLIST_NAMES = ["{} miks", "{} za vožnju", "Najbolje: {}", "{} vikend", "{} za učenje"]


# ───────────────────────── događaji (u memoriji) ─────────────────────────

def moment(max_days: float, since: datetime | None = None) -> datetime:
    """Trenutak u zadnjih max_days dana (češće skoriji), ali ne prije `since`."""
    start = max(NOW - timedelta(days=max_days), since or datetime.min.replace(tzinfo=timezone.utc))
    return NOW - timedelta(milliseconds=int((NOW - start).total_seconds() * 1000 * rng.random() ** 1.5))


def make_users(count: int = 110) -> list[dict]:
    rows = list(KNOWN)
    pool = [n + s for s in SUFFIXES[:2] for n in NAMES]
    genres, weights = list(GENRE_WEIGHTS), list(GENRE_WEIGHTS.values())
    for username in pool[: count - len(rows)]:
        main = rng.choices(genres, weights)[0]
        rows.append((username, main, rng.choice([g for g in genres if g != main])))
    return [{
        "id": uuid.uuid5(uuid.NAMESPACE_DNS, f"{username}.vinyl.local"), "username": username,
        "display_name": username.split("_")[0].capitalize(), "bio": f"Najviše slušam: {main}, {second}.",
        "main": main, "second": second,
    } for username, main, second in rows]


def make_taste(user: dict, by_genre: dict[str, list[dict]]) -> list[dict]:
    """Pjesme koje korisnik voli: ~70% glavni žanr, ~20% sporedni, ~10% bilo šta.
    Popularnije pjesme (rank) se biraju češće."""
    genres = list(by_genre)
    picked: dict[str, dict] = {}
    for _ in range(rng.randint(35, 65)):
        genre = rng.choices([user["main"], user["second"], rng.choice(genres)], [70, 20, 10])[0]
        songs = by_genre[genre]
        song = rng.choices(songs, [s["rank"] + 50_000 for s in songs])[0]
        picked[song["id"]] = song
    return list(picked.values())


def make_follows(users: list[dict]) -> list[tuple[dict, dict, datetime]]:
    """Prate se uglavnom ljudi istog ukusa, ali ne samo oni."""
    follows = []
    for u in users:
        others = [o for o in users if o is not u]
        weights = [6 if o["main"] == u["main"] else 3 if o["main"] == u["second"] else 1 for o in others]
        chosen = {o["username"]: o for o in rng.choices(others, weights, k=rng.randint(8, 20))}
        follows += [(u, o, moment(300)) for o in chosen.values()]
    return follows


def build(catalog: dict) -> dict:
    by_genre = defaultdict(list)
    for s in catalog["songs"]:
        by_genre[s["genres"][0]].append(s)

    users = make_users()
    follows = make_follows(users)
    followers = defaultdict(list)
    for a, b, _ in follows:
        followers[b["id"]].append(a)

    likes, plays, posts, post_likes, comments = [], [], [], [], []
    for u in users:
        for song in make_taste(u, by_genre):
            liked = rng.random() < 0.6
            if liked:
                likes.append((u, song, moment(180)))
            if not liked or rng.random() < 0.7:  # svaka pjesma iz ukusa je lajkovana ili slušana
                plays += [(u, song, moment(60)) for _ in range(min(20, 1 + int(rng.expovariate(1 / 3))))]
    liked_by = defaultdict(list)
    for u, song, _ in likes:
        liked_by[u["id"]].append(song)

    for u in users:
        songs = liked_by[u["id"]]
        for song in rng.sample(songs, min(len(songs), rng.randint(1, 6))):
            at = moment(45)
            post = {"id": uuid_from_time(at), "author": u, "song": song, "at": at, "caption": rng.choice(CAPTIONS)}
            posts.append(post)
            for f in followers[u["id"]]:
                if rng.random() < 0.35:
                    post_likes.append((f, post, moment(45, since=at)))
                if rng.random() < 0.08:
                    comments.append((f, post, moment(45, since=at), rng.choice(COMMENTS)))
    # Na kraju, da ostali podaci budu isti kao prije uvođenja plej-listi
    playlists = []
    for u in users:
        for genre in (u["main"], u["second"]):
            songs = [s for s in liked_by[u["id"]] if s["genres"][0] == genre]
            if len(songs) >= 4 and rng.random() < 0.8:
                at = moment(120)
                playlists.append({"id": uuid_from_time(at), "owner": u, "name": rng.choice(PLAYLIST_NAMES).format(genre),
                                  "at": at, "songs": rng.sample(songs, min(len(songs), rng.randint(6, 14)))})
    return {"playlists": playlists, "users": users, "follows": follows, "followers": followers, "likes": likes, "plays": plays,
            "posts": posts, "post_likes": post_likes, "comments": comments}


# ───────────────────────── upis u baze ─────────────────────────

def seed_postgres(d: dict) -> None:
    # Isti hash za sve testne naloge: bcrypt je namjerno spor, a lozinka je ista
    pw = bcrypt.hashpw(PASSWORD.encode(), bcrypt.gensalt()).decode()
    with postgres.get_pool().connection() as conn, conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO users (id, username, email, password_hash, display_name, bio) VALUES (%s, %s, %s, %s, %s, %s)",
            [(u["id"], u["username"], f"{u['username']}@example.com", pw, u["display_name"], u["bio"]) for u in d["users"]],
        )


def seed_neo4j(catalog: dict, d: dict) -> None:
    listened: dict[tuple, list] = {}
    for u, s, at in d["plays"]:
        row = listened.setdefault((str(u["id"]), s["id"]), [0, at])
        row[0] += 1
        row[1] = max(row[1], at)

    steps = [
        ("UNWIND $rows AS r MERGE (a:Artist {id: r.id}) SET a.name = r.name, a.image_url = r.image_url", catalog["artists"]),
        ("UNWIND $rows AS name MERGE (:Genre {name: name})", sorted({g for s in catalog["songs"] for g in s["genres"]})),
        ("""UNWIND $rows AS r
            MERGE (s:Song {id: r.id})
              SET s.title = r.title, s.album = r.album, s.artist_name = r.artist_name,
                  s.duration = r.duration, s.cover_url = r.cover_url
            WITH s, r
            CALL (s, r) { UNWIND r.artist_ids AS aid MATCH (a:Artist {id: aid}) MERGE (s)-[:PERFORMED_BY]->(a) }
            CALL (s, r) { UNWIND r.genres AS g MATCH (x:Genre {name: g}) MERGE (s)-[:HAS_GENRE]->(x) }""", catalog["songs"]),
        ("UNWIND $rows AS r MERGE (u:User {id: r.id}) SET u.username = r.username, u.display_name = r.display_name",
         [{"id": str(u["id"]), "username": u["username"], "display_name": u["display_name"]} for u in d["users"]]),
        ("UNWIND $rows AS r MATCH (a:User {id: r[0]}), (b:User {id: r[1]}) MERGE (a)-[f:FOLLOWS]->(b) SET f.since = r[2]",
         [[str(a["id"]), str(b["id"]), at] for a, b, at in d["follows"]]),
        ("UNWIND $rows AS r MATCH (u:User {id: r[0]}), (s:Song {id: r[1]}) MERGE (u)-[l:LIKED]->(s) SET l.at = r[2]",
         [[str(u["id"]), s["id"], at] for u, s, at in d["likes"]]),
        ("""UNWIND $rows AS r MATCH (u:User {id: r[0]}), (s:Song {id: r[1]})
            MERGE (u)-[l:LISTENED]->(s) SET l.count = r[2], l.last_at = r[3]""",
         [[uid, sid, count, last] for (uid, sid), (count, last) in listened.items()]),
    ]
    with neo4j.get_driver().session() as session:
        for query, rows in steps:
            session.run(query, rows=rows).consume()


def seed_cassandra(d: dict) -> None:
    session = cassandra.get_session()

    def write(cql: str, rows: list[tuple]) -> None:
        execute_concurrent_with_args(session, session.prepare(cql), rows, concurrency=100, raise_on_first_error=True)

    def insert(table: str, columns: str, rows: list[tuple], suffix: str = "") -> None:
        marks = ", ".join("?" * len(columns.split(",")))
        write(f"INSERT INTO {table} ({columns}) VALUES ({marks}) {suffix}", rows)

    song_cols = lambda s: (s["id"], s["title"], s["artist_name"])

    insert("song_likes_by_user", "user_id, song_id, liked_at", [(u["id"], s["id"], at) for u, s, at in d["likes"]])
    insert("liked_songs_by_user", "user_id, liked_at, song_id, song_title, artist_name, cover_url",
           [(u["id"], at, *song_cols(s), s["cover_url"]) for u, s, at in d["likes"]])
    insert("listening_history_by_user", "user_id, month, play_id, song_id, song_title, artist_name, cover_url",
           [(u["id"], at.strftime("%Y-%m"), uuid_from_time(at), *song_cols(s), s["cover_url"]) for u, s, at in d["plays"]])

    post_cols = lambda p: (*song_cols(p["song"]), p["song"]["album"], p["song"]["cover_url"], set(p["song"]["genres"]), p["caption"])
    insert("posts_by_user", "author_id, post_id, song_id, song_title, artist_name, album_name, cover_url, genres, caption",
           [(p["author"]["id"], p["id"], *post_cols(p)) for p in d["posts"]])
    insert("posts_by_id", "post_id, author_id", [(p["id"], p["author"]["id"]) for p in d["posts"]])
    # Fan-out: pratioci + autor; TTL je ostatak od 30 dana
    feed = []
    for p in d["posts"]:
        ttl = int((p["at"] + timedelta(days=FEED_DAYS) - NOW).total_seconds())
        if ttl > 0:
            feed += [(r["id"], p["id"], p["author"]["id"], p["author"]["username"], *post_cols(p), ttl)
                     for r in [p["author"], *d["followers"][p["author"]["id"]]]]
    feed_cols = "user_id, post_id, author_id, author_name, song_id, song_title, artist_name, album_name, cover_url, genres, caption"
    write(f"INSERT INTO feed_by_user ({feed_cols}) VALUES ({', '.join('?' * 11)}) USING TTL ?", feed)

    insert("post_likes_by_user", "user_id, post_id, liked_at", [(u["id"], p["id"], at) for u, p, at in d["post_likes"]])
    insert("likes_by_post", "post_id, user_id, username, liked_at",
           [(p["id"], u["id"], u["username"], at) for u, p, at in d["post_likes"]])
    insert("comments_by_post", "post_id, comment_id, author_id, author_name, text",
           [(p["id"], uuid_from_time(at), u["id"], u["username"], text) for u, p, at, text in d["comments"]])

    # Brojači: zbir iz istih događaja, jedan UPDATE po brojaču
    counters = [
        ("post_stats", "like_count", "post_id", Counter(p["id"] for _, p, _ in d["post_likes"])),
        ("post_stats", "comment_count", "post_id", Counter(p["id"] for _, p, _, _ in d["comments"])),
        ("user_stats", "like_count", "user_id", Counter(u["id"] for u, _, _ in d["likes"])),
        ("user_stats", "play_count", "user_id", Counter(u["id"] for u, _, _ in d["plays"])),
        ("user_stats", "post_count", "user_id", Counter(p["author"]["id"] for p in d["posts"])),
        ("song_stats", "like_count", "song_id", Counter(s["id"] for _, s, _ in d["likes"])),
        ("song_stats", "play_count", "song_id", Counter(s["id"] for _, s, _ in d["plays"])),
    ]
    for table, column, key, counts in counters:
        write(f"UPDATE {table} SET {column} = {column} + ? WHERE {key} = ?", [(n, k) for k, n in counts.items()])


def seed_playlists(d: dict) -> None:
    session = cassandra.get_session()
    lists = d["playlists"]
    for cql, rows in [
        ("INSERT INTO playlists_by_user (user_id, playlist_id, name) VALUES (?, ?, ?)",
         [(p["owner"]["id"], p["id"], p["name"]) for p in lists]),
        ("""INSERT INTO songs_by_playlist (playlist_id, name, owner_id, owner_name, song_id, song_title,
            artist_name, album_name, cover_url, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
         [(p["id"], p["name"], p["owner"]["id"], p["owner"]["username"], s["id"], s["title"], s["artist_name"],
           s["album"], s["cover_url"], p["at"] + timedelta(milliseconds=i)) for p in lists for i, s in enumerate(p["songs"])]),
    ]:
        execute_concurrent_with_args(session, session.prepare(cql), rows, concurrency=100, raise_on_first_error=True)
    with neo4j.get_driver().session() as g:
        g.run("""UNWIND $rows AS r
            MATCH (u:User {id: r.owner})
            MERGE (p:Playlist {id: r.id}) SET p.name = r.name
            MERGE (u)-[:CREATED]->(p)
            WITH p, r UNWIND r.songs AS sid
            MATCH (s:Song {id: sid}) MERGE (p)-[:CONTAINS]->(s)""",
              rows=[{"owner": str(p["owner"]["id"]), "id": str(p["id"]), "name": p["name"],
                     "songs": [s["id"] for s in p["songs"]]} for p in lists]).consume()


# ───────────────────────── pokretanje ─────────────────────────

def is_empty() -> bool:
    with postgres.get_pool().connection() as conn:
        users = conn.execute("SELECT count(*) FROM users").fetchone()[0]
    with neo4j.get_driver().session() as s:
        nodes = s.run("MATCH (n) RETURN count(n) AS n").single()["n"]
    session = cassandra.get_session()
    rows = any(session.execute(f"SELECT * FROM {t} LIMIT 1").one() for t in TABLES)
    return not (users or nodes or rows)


def reset() -> None:
    with postgres.get_pool().connection() as conn:
        conn.execute("TRUNCATE users")
    with neo4j.get_driver().session() as s:
        s.run("MATCH (n) CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 1000 ROWS").consume()
    for t in TABLES:
        cassandra.get_session().execute(f"TRUNCATE {t}", timeout=60)


def main() -> None:
    catalog = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
    cassandra.connect()
    neo4j.connect()
    neo4j.init_schema()
    postgres.connect()
    try:
        if "--playlists" in sys.argv:
            with postgres.get_pool().connection() as conn:
                if not conn.execute("SELECT 1 FROM users WHERE username = 'amar'").fetchone():
                    sys.exit("Baze su prazne. Pokreni bez --playlists.")
            if cassandra.get_session().execute("SELECT * FROM playlists_by_user LIMIT 1").one():
                sys.exit("Plej-liste već postoje.")
            data = build(catalog)
            seed_playlists(data)
            print(f"[OK] {len(data['playlists'])} plej-listi")
            return
        if "--reset" in sys.argv:
            print("Brišem postojeće podatke…")
            reset()
        elif not is_empty():
            sys.exit("Baze nisu prazne. Ako želiš OBRISATI sve podatke i napuniti ponovo, dodaj --reset.")

        data = build(catalog)
        for name, step in [("Postgres", lambda: seed_postgres(data)), ("Neo4j", lambda: seed_neo4j(catalog, data)),
                           ("Cassandra", lambda: seed_cassandra(data)), ("Plej-liste", lambda: seed_playlists(data))]:
            step()
            print(f"[OK] {name}")
        print(f"{len(catalog['songs'])} pjesama, " + ", ".join(
            f"{len(data[k])} {label}" for k, label in [
                ("users", "korisnika"), ("follows", "praćenja"), ("likes", "lajkova"), ("plays", "slušanja"),
                ("posts", "objava"), ("post_likes", "lajkova objava"), ("comments", "komentara"), ("playlists", "plej-listi")]))
        # "Ko trenutno sluša" ima TTL 5 min: ovo se vidi samo neposredno poslije punjenja (kasnije: seed.live)
        print(f"[OK] {live.simulate()} ljudi upravo sluša (vidi se 5 minuta; ponovo: python -m seed.live)")
        print(f'Prijava: npr. "amar", lozinka "{PASSWORD}"')
    finally:
        cassandra.close()
        neo4j.close()
        postgres.close()


if __name__ == "__main__":
    main()
