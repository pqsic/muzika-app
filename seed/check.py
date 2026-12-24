"""Provjeri seed: da li se baze slažu i da li su preporuke smislene (PLAN 3.7).

    docker compose exec backend python -m seed.check

Samo čita. Izlazni kod je 1 ako neka provjera ne prođe.
"""
import re
import sys
import uuid
from collections import Counter
from pathlib import Path

from cassandra.concurrent import execute_concurrent_with_args

from app.db import cassandra, neo4j, postgres
from app.repositories import neo4j_repo

N3 = """
MATCH (me:User {id: $userId})-[:LIKED|LISTENED]->(s:Song)
WITH me, collect(DISTINCT s) AS mine
UNWIND mine AS s
MATCH (s)<-[:LIKED|LISTENED]-(other:User)
WHERE other <> me AND NOT (me)-[:FOLLOWS]->(other)
WITH me, size(mine) AS myCount, other, count(DISTINCT s) AS common
MATCH (other)-[:LIKED|LISTENED]->(os:Song)
WITH other, common, myCount, count(DISTINCT os) AS otherCount
WITH other, common, myCount + otherCount - common AS unionSize
RETURN other.id AS id, other.username AS username,
       round(100.0 * common / unionSize) AS match_percent
ORDER BY match_percent DESC
LIMIT 5
"""
N4 = """
MATCH (me:User {id: $userId})-[:LIKED|LISTENED]->(s:Song)<-[:LIKED|LISTENED]-(other:User)
WHERE other <> me
WITH me, other, count(DISTINCT s) AS common
ORDER BY common DESC LIMIT 50
MATCH (other)-[:LIKED|LISTENED]->(rec:Song)
WHERE NOT (me)-[:LIKED|LISTENED]->(rec)
WITH DISTINCT other, common, rec
WITH rec, sum(common) AS score, count(DISTINCT other) AS fans
RETURN rec.id AS id, rec.title AS title, rec.artist_name AS artist, rec.album AS album, score, fans
ORDER BY score DESC, fans DESC
LIMIT 25
"""
failed = False


def check(label: str, ok: bool, detail: str = "") -> None:
    global failed
    failed |= not ok
    print(f"[{'OK' if ok else '!!'}] {label} {detail}")


def main() -> None:
    cassandra.connect()
    neo4j.connect()
    postgres.connect()
    cs = cassandra.get_session()
    with neo4j.get_driver().session() as g, postgres.get_pool().connection() as pg:
        # bio ima oblik "Najviše slušam: Rock, Indie.": odatle znamo ukus koji je seed zadao
        users = {str(i): (name, re.findall(r"[\w-]+", bio.split(":")[1]))
                 for i, name, bio in pg.execute("SELECT id, username, bio FROM users WHERE bio LIKE 'Najviše slušam:%'")}
        ids = [(uuid.UUID(u),) for u in users]

        # ── baze se slažu ──
        graph = {r["id"]: r for r in g.run("""MATCH (u:User) RETURN u.id AS id,
            COUNT { (u)-[:LIKED]->() } AS likes,
            reduce(n = 0, c IN [(u)-[l:LISTENED]->() | l.count] | n + c) AS plays""")}
        check("isti korisnici u Postgresu i Neo4j", set(graph) == {str(i) for i, in pg.execute("SELECT id FROM users")}, f"({len(graph)})")
        for table, field in [("liked_songs_by_user", "likes"), ("song_likes_by_user", "likes"), ("listening_history_by_user", "plays")]:
            rows = Counter(str(r.user_id) for r in cs.execute(f"SELECT user_id FROM {table}"))
            check(f"{table} = Neo4j", all(rows[u] == graph[u][field] for u in users), f"({sum(rows.values())})")
        stats = {str(r.user_id): r for r in cs.execute("SELECT * FROM user_stats")}
        check("user_stats = Neo4j", all((stats[u].like_count or 0, stats[u].play_count or 0) == (graph[u]["likes"], graph[u]["plays"]) for u in users))

        posts = {(r.author_id, r.post_id) for r in cs.execute("SELECT author_id, post_id FROM posts_by_user")}
        check("posts_by_id = posts_by_user", posts == {(r.author_id, r.post_id) for r in cs.execute(
            "SELECT author_id, post_id FROM posts_by_id")}, f"({len(posts)})")
        post_likes = {(r.user_id, r.post_id) for r in cs.execute("SELECT user_id, post_id FROM post_likes_by_user")}
        check("likes_by_post = post_likes_by_user", post_likes == {(r.user_id, r.post_id) for r in cs.execute(
            "SELECT user_id, post_id FROM likes_by_post")}, f"({len(post_likes)})")
        post_ids = {i for _, i in posts}
        check("lajkovi samo na objavama koje postoje", all(p in post_ids for _, p in post_likes))

        lists = {r["id"]: set(r["s"]) for r in g.run(
            "MATCH (p:Playlist) OPTIONAL MATCH (p)-[:CONTAINS]->(s) RETURN p.id AS id, collect(s.id) AS s")}
        stored: dict[str, set] = {str(r.playlist_id): set() for r in cs.execute("SELECT playlist_id FROM playlists_by_user")}
        for r in cs.execute("SELECT playlist_id, song_id FROM songs_by_playlist"):
            if r.song_id:
                stored.setdefault(str(r.playlist_id), set()).add(r.song_id)
        check("plej-liste = Neo4j", stored == lists, f"({len(lists)})")

        # ── feed = moje objave + objave ljudi koje pratim, zadnjih 30 dana ──
        query = cs.prepare("SELECT post_id, author_id, ttl(author_id) AS t FROM feed_by_user WHERE user_id = ?")
        feeds = {str(i[0]): list(res.result_or_exc) for i, res in zip(ids, execute_concurrent_with_args(cs, query, ids))}
        allowed = {r["id"]: set(r["f"]) | {r["id"]} for r in g.run(
            "MATCH (u:User) OPTIONAL MATCH (u)-[:FOLLOWS]->(f) RETURN u.id AS id, collect(f.id) AS f")}
        entries = [(u, r) for u, rows in feeds.items() for r in rows]
        check("feed sadrži samo moje i autore koje pratim", all(str(r.author_id) in allowed[u] for u, r in entries), f"({len(entries)} redova)")
        check("svaki red u feedu ističe za najviše 30 dana", all(r.t and r.t <= 30 * 86400 for _, r in entries))

        # ── preporuke ──
        songs = {r["id"]: set(r["g"]) for r in g.run("MATCH (s:Song)-[:HAS_GENRE]->(x) RETURN s.id AS id, collect(x.name) AS g")}
        hits = total = same = pairs = 0
        chance = 0.0
        empty = 0
        for u, (_, taste) in users.items():
            recs = [r["id"] for r in g.run(N4, userId=u)]
            empty += not recs
            hits += sum(bool(songs[s] & set(taste)) for s in recs)
            total += len(recs)
            chance += sum(bool(x & set(taste)) for x in songs.values()) / len(songs)
            similar = [r["id"] for r in g.run(N3, userId=u)]
            same += sum(bool(set(users[o][1]) & set(taste)) for o in similar)
            pairs += len(similar)
        chance /= len(users)
        check("N4 vraća preporuke za svakog korisnika", empty == 0)
        check("N4 pogađa ukus bolje od slučajnosti", hits / total > 1.5 * chance, f"({hits / total:.0%} iz omiljenih žanrova, slučajno bi bilo {chance:.0%})")
        # koliko parova korisnika uopšte dijeli neki žanr = očekivano kad bi se birali nasumično
        tastes = [set(t) for _, t in users.values()]
        base = sum(bool(a & b) for i, a in enumerate(tastes) for b in tastes[:i]) / (len(tastes) * (len(tastes) - 1) / 2)
        check("N3 nalazi ljude sličnog ukusa", same / pairs > 1.5 * base, f"({same / pairs:.0%} dijeli žanr, slučajno bi bilo {base:.0%})")

        # N13 se provjerava prostim skupovima, bez samog upita
        loves = {r["id"]: set(r["s"]) for r in g.run(
            "MATCH (u:User) OPTIONAL MATCH (u)-[:LIKED|LISTENED]->(s) RETURN u.id AS id, collect(DISTINCT s.id) AS s")}
        names = {r["id"]: r["name"] for r in g.run("MATCH (u:User) RETURN u.id AS id, u.username AS name")}
        ok, count = True, 0
        for u in users:
            follows = allowed[u] - {u}
            candidates = Counter(s for f in follows for s in loves[f] if s not in loves[u])
            recs = neo4j_repo.songs_from_following(uuid.UUID(u))
            count += len(recs)
            ok &= [r["people"] for r in recs] == [n for _, n in candidates.most_common(6)]
            ok &= all(candidates[r["id"]] == r["people"] and
                      set(r["via"]) <= {names[f] for f in follows if r["id"] in loves[f]} for r in recs)
        check("N13 daje nove pjesme koje vole ljudi koje pratim", ok and count > 0, f"({count})")

        amar = next(u for u, (name, _) in users.items() if name == "amar")
        print("\nPrimjer: amar", users[amar][1])
        for r in g.run(N3, userId=amar):
            print(f"  {r['match_percent']:.0f}%  {r['username']}  {users[r['id']][1]}")
        for r in list(g.run(N4, userId=amar))[:8]:
            print(f"  {r['title']} · {r['artist']}  (score {r['score']}, {r['fans']} korisnika)")
    cassandra.close()
    neo4j.close()
    postgres.close()
    sys.exit(failed)


if __name__ == "__main__":
    main()
