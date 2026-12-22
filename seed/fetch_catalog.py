"""Preuzmi katalog pjesama iz Deezera u seed/catalog.json.

    docker compose exec backend python -m seed.fetch_catalog

Pokreće se samo kad želimo NOVI katalog. catalog.json je u gitu, pa svi u timu
imaju iste pjesme (i iste ID-jeve) bez ponovnog preuzimanja.

- Žanr dolazi iz liste ARTISTS ispod: Deezer ga ne daje na pjesmi.
- preview (30 s) se NE čuva: Deezer link ističe za 15 minuta, pa ga backend
  mora tražiti pri puštanju (GET https://api.deezer.com/track/{id}).
"""
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = "https://api.deezer.com"
OUT = Path(__file__).with_name("catalog.json")
SONGS_PER_ARTIST = 11

# Glavni žanr → izvođači. Drugi član para su dodatni žanrovi.
ARTISTS: dict[str, list[tuple[str, list[str]]]] = {
    "Rock": [
        ("Linkin Park", ["Metal"]), ("Eagles", []), ("Queen", []), ("Nirvana", []),
        ("Metallica", ["Metal"]), ("AC/DC", []), ("Guns N' Roses", []), ("Pink Floyd", []),
        ("Red Hot Chili Peppers", []), ("Foo Fighters", []), ("Bijelo Dugme", []),
    ],
    "Pop": [
        ("Coldplay", ["Rock"]), ("Taylor Swift", []), ("Adele", []), ("Ed Sheeran", []),
        ("Dua Lipa", []), ("Bruno Mars", []), ("Rihanna", []), ("Lady Gaga", []),
        ("Ariana Grande", []), ("Michael Jackson", []), ("Dino Merlin", []),
    ],
    "Hip-hop": [
        ("Eminem", []), ("JAY Z", []), ("Kendrick Lamar", []), ("Drake", []),
        ("Kanye West", []), ("50 Cent", []), ("Snoop Dogg", []), ("2Pac", []),
        ("Travis Scott", []), ("Edo Maajka", []),
    ],
    "Elektronika": [
        ("Daft Punk", []), ("The Prodigy", []), ("The Chemical Brothers", []), ("deadmau5", []),
        ("Calvin Harris", ["Pop"]), ("Avicii", ["Pop"]), ("David Guetta", ["Pop"]),
        ("Massive Attack", []), ("Justice", []), ("Moby", []),
    ],
    "Jazz": [
        ("Miles Davis", []), ("John Coltrane", []), ("Louis Armstrong", []), ("Ella Fitzgerald", []),
        ("Billie Holiday", []), ("Chet Baker", []), ("Dave Brubeck", []), ("Nina Simone", []),
        ("Bill Evans", []), ("Norah Jones", ["Pop"]),
    ],
    "Indie": [
        ("Radiohead", ["Rock"]), ("Arctic Monkeys", ["Rock"]), ("The Strokes", ["Rock"]),
        ("Tame Impala", []), ("Arcade Fire", []), ("The National", []), ("Bon Iver", []),
        ("Florence + The Machine", []), ("Vampire Weekend", []), ("The xx", ["Elektronika"]),
    ],
    "Klasika": [
        ("Ludwig van Beethoven", []), ("Wolfgang Amadeus Mozart", []), ("Johann Sebastian Bach", []),
        ("Frédéric Chopin", []), ("Antonio Vivaldi", []), ("Claude Debussy", []),
        ("Franz Schubert", []), ("Erik Satie", []), ("Ludovico Einaudi", []), ("Yo-Yo Ma", []),
    ],
    "Sevdah": [
        ("Himzo Polovina", []), ("Safet Isovic", []), ("Zaim Imamović", []), ("Amira Medunjanin", []),
        ("Mostar Sevdah Reunion", []), ("Damir Imamovic", []), ("Bozo Vreco", []),
        ("Nedžad Salković", []), ("Hanka Paldum", []), ("Zehra Deovic", []),
    ],
}

# Verzije iste pjesme koje ne želimo kao poseban čvor
SKIP = re.compile(r"\b(live|remix|karaoke|instrumental|acoustic|demo|sped up|slowed|commentary|mixed)\b", re.I)


def get(path: str, **params) -> dict:
    """GET na Deezer, uz ponavljanje ako odbije (ograničenje je 50 zahtjeva / 5 s)."""
    url = f"{API}{path}?{urllib.parse.urlencode(params)}"
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=20) as res:
                body = json.load(res)
            if "error" not in body:
                return body
            problem = body["error"]
        except OSError as e:
            problem = e
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"Deezer ne odgovara za {url}: {problem}")


def find_artist(name: str) -> dict | None:
    """Tačno ime; ako ih ima više istoimenih, onaj sa najviše fanova."""
    found = get("/search/artist", q=name, limit=15)["data"]
    exact = [a for a in found if a["name"].casefold() == name.casefold()]
    return max(exact, key=lambda a: a["nb_fan"], default=None)


def load_artist(name: str) -> tuple[dict | None, list[dict]]:
    artist = find_artist(name)
    return artist, get(f"/artist/{artist['id']}/top", limit=50)["data"] if artist else []


def main() -> None:
    songs: dict[str, dict] = {}
    artists: dict[str, dict] = {}
    seen_titles: set[tuple[str, str]] = set()

    # Čekanje na mrežu ide paralelno; obrada ispod ide redom, pa je rezultat uvijek isti.
    names = [name for entries in ARTISTS.values() for name, _ in entries]
    with ThreadPoolExecutor(max_workers=6) as pool:
        loaded = dict(zip(names, pool.map(load_artist, names)))

    for genre, entries in ARTISTS.items():
        for name, extra in entries:
            artist, top = loaded[name]
            if artist is None:
                print(f"[!!] {genre}: nema izvođača '{name}', preskačem")
                continue
            added = 0
            for t in top:
                if added == SONGS_PER_ARTIST:
                    break
                sid, title = str(t["id"]), t["title_short"].strip()
                key = (artist["name"].casefold(), re.sub(r"\W+", "", title.casefold()))
                if SKIP.search(t["title"]) or key in seen_titles or not t["album"].get("cover_big"):
                    continue
                seen_titles.add(key)
                if sid in songs:  # ista pjesma kod dva naša izvođača: samo dodaj žanr
                    songs[sid]["genres"] = list(dict.fromkeys(songs[sid]["genres"] + [genre]))
                    continue
                people = {c["id"]: c for c in t.get("contributors") or [t["artist"]]}
                for c in people.values():
                    artists[str(c["id"])] = {"id": str(c["id"]), "name": c["name"], "image_url": c.get("picture_big")}
                songs[sid] = {
                    "id": sid,
                    "title": title,
                    "album": t["album"]["title"],
                    "artist_name": ", ".join(c["name"] for c in people.values()),
                    "artist_ids": [str(i) for i in people],
                    "duration": t["duration"],
                    "cover_url": t["album"]["cover_big"],
                    "genres": [genre, *extra],
                    "rank": t["rank"],  # popularnost na Deezeru; koristi je samo seed.py
                }
                added += 1
            print(f"[OK] {genre}: {artist['name']} ({artist['nb_fan']} fanova) → {added}")

    OUT.write_text(
        json.dumps({"artists": list(artists.values()), "songs": list(songs.values())}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    print(f"\n{len(songs)} pjesama, {len(artists)} izvođača → {OUT.name}")


if __name__ == "__main__":
    main()
