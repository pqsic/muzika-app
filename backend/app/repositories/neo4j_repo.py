"""Upiti nad Neo4j. N1–N13 su oznake upita (svaka funkcija ima kratak opis)."""
import re
from datetime import datetime
from uuid import UUID

from app.db.neo4j import get_driver

# Pjesma u obliku koji traži schemas.Song (s je čvor Song)
_SONG = """s.id AS id, s.title AS title, s.artist_name AS artist, s.album AS album, s.cover_url AS cover_url,
       [(s)-[:HAS_GENRE]->(g) | g.name] AS genres"""


def _run(query: str, **params) -> list[dict]:
    params = {k: str(v) if isinstance(v, UUID) else v for k, v in params.items()}
    with get_driver().session() as session:
        return session.run(query, **params).data()


# ───────── katalog ─────────

def song(song_id: str) -> dict | None:
    rows = _run(f"MATCH (s:Song {{id: $id}}) RETURN {_SONG}", id=song_id)
    return rows[0] if rows else None


def genres() -> list[str]:
    return [r["name"] for r in _run("MATCH (g:Genre) RETURN g.name AS name ORDER BY name")]


def songs_by_genre(genre: str) -> list[dict]:
    """N10"""
    return _run(f"""
        MATCH (:Genre {{name: $genre}})<-[:HAS_GENRE]-(s:Song)
        WITH s, COUNT {{ (s)<-[:LIKED]-() }} AS likes
        ORDER BY likes DESC LIMIT 30
        RETURN {_SONG}""", genre=genre)


def popular_songs() -> list[dict]:
    """N11: hladan start za N4"""
    return _run(f"""
        MATCH (s:Song)
        WITH s, COUNT {{ (s)<-[:LIKED]-() }} AS likes
        ORDER BY likes DESC LIMIT 25
        RETURN {_SONG}""")


# ───────── pretraga (N9) ─────────

def _lucene(text: str) -> str:
    """'linkin par' → 'linkin* AND par*'. Specijalni znakovi se izbacuju."""
    words = [w.strip("'") for w in re.findall(r"[\w']+", text)]
    return " AND ".join(f"{w}*" for w in words if w)


def search(text: str) -> dict:
    query = _lucene(text)
    if not query:
        return {"songs": [], "artists": [], "users": []}
    return {
        "songs": _run(f"""
            CALL db.index.fulltext.queryNodes('song_text_search', $q) YIELD node AS s, score
            WITH s, score ORDER BY score DESC LIMIT 20
            RETURN {_SONG}""", q=query),
        "artists": _run("""
            CALL db.index.fulltext.queryNodes('artist_search', $q) YIELD node, score
            RETURN node.id AS id, node.name AS name, node.image_url AS image_url
            ORDER BY score DESC LIMIT 5""", q=query),
        "users": _run("""
            CALL db.index.fulltext.queryNodes('user_search', $q) YIELD node, score
            RETURN node.id AS id, node.username AS username
            ORDER BY score DESC LIMIT 5""", q=query),
    }


# ───────── korisnik (kopija iz Postgresa) ─────────

def save_user(user: dict) -> None:
    _run("MERGE (u:User {id: $id}) SET u.username = $username, u.display_name = $display_name",
         id=user["id"], username=user["username"], display_name=user["display_name"])


# ───────── praćenje ─────────

def follow(me: UUID, other: UUID) -> bool:
    """False ako nekog od dva čvora User nema: MATCH tada ne nađe ništa, pa MERGE tiho ne upiše vezu."""
    return bool(_run("""
        MATCH (a:User {id: $me}), (b:User {id: $other})
        MERGE (a)-[r:FOLLOWS]->(b) ON CREATE SET r.since = datetime()
        RETURN true AS ok""", me=me, other=other))


def unfollow(me: UUID, other: UUID) -> None:
    _run("MATCH (:User {id: $me})-[r:FOLLOWS]->(:User {id: $other}) DELETE r", me=me, other=other)


def is_following(me: UUID, other: UUID) -> bool:
    return _run("RETURN EXISTS { (:User {id: $me})-[:FOLLOWS]->(:User {id: $other}) } AS f", me=me, other=other)[0]["f"]


def follower_ids(user_id: UUID) -> list[UUID]:
    """N2: kome ide fan-out"""
    return [UUID(r["id"]) for r in _run(
        "MATCH (:User {id: $id})<-[:FOLLOWS]-(f:User) RETURN f.id AS id", id=user_id)]


def followers(user_id: UUID) -> list[dict]:
    return _run("""MATCH (:User {id: $id})<-[:FOLLOWS]-(f:User)
        RETURN f.id AS id, f.username AS username ORDER BY username""", id=user_id)


def following(user_id: UUID) -> list[dict]:
    return _run("""MATCH (:User {id: $id})-[:FOLLOWS]->(f:User)
        RETURN f.id AS id, f.username AS username ORDER BY username""", id=user_id)


def follow_counts(user_id: UUID) -> dict:
    """N6"""
    rows = _run("""MATCH (u:User {id: $id})
        RETURN COUNT { (u)<-[:FOLLOWS]-() } AS followers, COUNT { (u)-[:FOLLOWS]->() } AS following""", id=user_id)
    return rows[0] if rows else {"followers": 0, "following": 0}


def friends_last_seen(user_id: UUID) -> list[dict]:
    """N1: koga pratim i kad je zadnji put slušao"""
    rows = _run("""
        MATCH (:User {id: $id})-[:FOLLOWS]->(f:User)-[r:LISTENED]->(:Song)
        RETURN f.id AS id, f.username AS username, max(r.last_at) AS last_at
        ORDER BY last_at DESC LIMIT 20""", id=user_id)
    return [{**r, "id": UUID(r["id"]), "last_at": r["last_at"].to_native()} for r in rows]


# ───────── ukus (kopija lajkova i slušanja iz Cassandre) ─────────

def add_like(user_id: UUID, song_id: str, at: datetime) -> None:
    _run("""MATCH (u:User {id: $user}), (s:Song {id: $song})
        MERGE (u)-[r:LIKED]->(s) ON CREATE SET r.at = $at""", user=user_id, song=song_id, at=at)


def remove_like(user_id: UUID, song_id: str) -> None:
    _run("MATCH (:User {id: $user})-[r:LIKED]->(:Song {id: $song}) DELETE r", user=user_id, song=song_id)


def add_listen(user_id: UUID, song_id: str, at: datetime) -> None:
    _run("""MATCH (u:User {id: $user}), (s:Song {id: $song})
        MERGE (u)-[r:LISTENED]->(s)
          ON CREATE SET r.count = 1, r.last_at = $at
          ON MATCH  SET r.count = r.count + 1, r.last_at = $at""", user=user_id, song=song_id, at=at)


def top_genres(user_id: UUID) -> list[dict]:
    """N7"""
    return _run("""
        MATCH (u:User {id: $id})-[r:LIKED|LISTENED]->(:Song)-[:HAS_GENRE]->(g:Genre)
        WITH g, sum(CASE
                      WHEN type(r) = 'LIKED' THEN 3
                      WHEN r.count > 10      THEN 10
                      ELSE r.count
                    END) AS score
        RETURN g.name AS name, score
        ORDER BY score DESC LIMIT 5""", id=user_id)


def taste_match(me: UUID, other: UUID) -> dict:
    """N8"""
    rows = _run("""
        MATCH (a:User {id: $me}), (b:User {id: $other})
        CALL (a, b) {
          MATCH (a)-[:LIKED|LISTENED]->(s:Song)<-[:LIKED|LISTENED]-(b)
          RETURN count(DISTINCT s) AS common_songs
        }
        CALL (a, b) {
          OPTIONAL MATCH (a)-[:LIKED|LISTENED]->(:Song)-[:PERFORMED_BY]->(ar:Artist)
          WITH b, collect(DISTINCT ar) AS aArtists
          OPTIONAL MATCH (b)-[:LIKED|LISTENED]->(:Song)-[:PERFORMED_BY]->(br:Artist)
          WHERE br IN aArtists
          RETURN count(DISTINCT br) AS common_artists
        }
        CALL (a, b) {
          OPTIONAL MATCH (a)-[:FOLLOWS]->(f:User)<-[:FOLLOWS]-(b)
          RETURN count(DISTINCT f) AS common_friends
        }
        CALL (a) { OPTIONAL MATCH (a)-[:LIKED|LISTENED]->(s:Song) RETURN count(DISTINCT s) AS na }
        CALL (b) { OPTIONAL MATCH (b)-[:LIKED|LISTENED]->(s:Song) RETURN count(DISTINCT s) AS nb }
        RETURN common_songs, common_artists, common_friends,
               CASE WHEN na + nb - common_songs = 0 THEN 0
                    ELSE toInteger(round(100.0 * common_songs / (na + nb - common_songs))) END AS match_percent""",
        me=me, other=other)
    return rows[0] if rows else {"common_songs": 0, "common_artists": 0, "common_friends": 0, "match_percent": 0}


# ───────── preporuke ─────────

def recommended_songs(user_id: UUID) -> list[dict]:
    """N4: pjesme koje vole korisnici sa istim pjesmama kao ja"""
    return _run(f"""
        MATCH (me:User {{id: $id}})-[:LIKED|LISTENED]->(x:Song)<-[:LIKED|LISTENED]-(other:User)
        WHERE other <> me
        WITH me, other, count(DISTINCT x) AS common
        ORDER BY common DESC LIMIT 50
        MATCH (other)-[:LIKED|LISTENED]->(s:Song)
        WHERE NOT (me)-[:LIKED|LISTENED]->(s)
        WITH DISTINCT other, common, s
        WITH s, sum(common) AS score, count(DISTINCT other) AS fans
        ORDER BY score DESC, fans DESC LIMIT 25
        RETURN {_SONG}""", id=user_id)


def songs_from_following(user_id: UUID) -> list[dict]:
    """N13: pjesme koje vole ljudi koje pratim, a ja ih još nisam ni lajkovao ni slušao.
    Prvo one koje voli više ljudi; lajk nosi 3 boda, a slušanje najviše 3."""
    return _run(f"""
        MATCH (me:User {{id: $id}})-[:FOLLOWS]->(f:User)-[r:LIKED|LISTENED]->(s:Song)
        WHERE NOT (me)-[:LIKED|LISTENED]->(s)
        WITH s, f,
             sum(CASE
                   WHEN type(r) = 'LIKED' THEN 3
                   WHEN r.count > 3       THEN 3
                   ELSE r.count
                 END) AS points,
             max(coalesce(r.at, r.last_at)) AS last_at
        ORDER BY points DESC, f.username
        WITH s, count(f) AS people, sum(points) AS score, max(last_at) AS last_at,
             collect(f.username)[..2] AS via
        ORDER BY people DESC, score DESC, last_at DESC LIMIT 6
        RETURN {_SONG}, people, via""", id=user_id)


def similar_users(user_id: UUID) -> list[dict]:
    """N3: Jaccard sličnost"""
    return _run("""
        MATCH (me:User {id: $id})-[:LIKED|LISTENED]->(s:Song)
        WITH me, collect(DISTINCT s) AS mine
        UNWIND mine AS s
        MATCH (s)<-[:LIKED|LISTENED]-(other:User)
        WHERE other <> me AND NOT (me)-[:FOLLOWS]->(other)
        WITH me, size(mine) AS myCount, other, count(DISTINCT s) AS common
        MATCH (other)-[:LIKED|LISTENED]->(os:Song)
        WITH other, common, myCount, count(DISTINCT os) AS otherCount
        WITH other, common, myCount + otherCount - common AS unionSize
        RETURN other.id AS id, other.username AS username,
               toInteger(round(100.0 * common / unionSize)) AS match_percent
        ORDER BY match_percent DESC LIMIT 5""", id=user_id)


def friends_of_friends(user_id: UUID) -> list[dict]:
    """N5"""
    return _run("""
        MATCH (me:User {id: $id})-[:FOLLOWS]->(f:User)-[:FOLLOWS]->(fof:User)
        WHERE fof <> me AND NOT (me)-[:FOLLOWS]->(fof)
        RETURN fof.id AS id, fof.username AS username,
               count(DISTINCT f) AS mutual, collect(DISTINCT f.username)[..3] AS via
        ORDER BY mutual DESC LIMIT 10""", id=user_id)


# ───────── plej-liste (kopija iz Cassandre) ─────────

def save_playlist(owner_id: UUID, playlist_id: UUID, name: str) -> None:
    _run("""MATCH (u:User {id: $owner})
        MERGE (p:Playlist {id: $id}) SET p.name = $name
        MERGE (u)-[:CREATED]->(p)""", owner=owner_id, id=playlist_id, name=name)


def remove_playlist(playlist_id: UUID) -> None:
    _run("MATCH (p:Playlist {id: $id}) DETACH DELETE p", id=playlist_id)


def add_playlist_song(playlist_id: UUID, song_id: str) -> None:
    _run("MATCH (p:Playlist {id: $id}), (s:Song {id: $song}) MERGE (p)-[:CONTAINS]->(s)", id=playlist_id, song=song_id)


def remove_playlist_song(playlist_id: UUID, song_id: str) -> None:
    _run("MATCH (:Playlist {id: $id})-[r:CONTAINS]->(:Song {id: $song}) DELETE r", id=playlist_id, song=song_id)


def songs_for_playlist(playlist_id: UUID) -> list[dict]:
    """N12: pjesme koje su u drugim listama zajedno sa pjesmama iz ove"""
    return _run(f"""
        MATCH (p:Playlist {{id: $id}})-[:CONTAINS]->(x:Song)<-[:CONTAINS]-(other:Playlist)
        WITH p, other, count(x) AS common
        MATCH (other)-[:CONTAINS]->(s:Song)
        WHERE NOT (p)-[:CONTAINS]->(s)
        WITH s, sum(common) AS score, count(other) AS lists
        ORDER BY score DESC, lists DESC LIMIT 6
        RETURN {_SONG}""", id=playlist_id)
