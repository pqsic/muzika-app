# Neo4j model podataka

Neo4j u aplikaciji čuva **mrežu odnosa**: ko koga prati, ko voli koje pjesme, koje pjesme pripadaju kojim izvođačima i žanrovima.
Na osnovu toga daje **preporuke** (pjesme, ljudi) i **analizu ukusa**.

Za razliku od Cassandre (tabela po upitu), ovdje postoji **jedan graf** nad kojim se pišu različiti upiti.

Šema (constraints, indeksi): [`db/neo4j/schema.cypher`](../db/neo4j/schema.cypher)

---

## 1. Model

```
               FOLLOWS {since}
    (:User) ───────────────────► (:User)
       │  │
       │  └──── LISTENED {count, last_at} ────┐
       │                                      ▼
       └────── LIKED {at} ──────────────► (:Song) ──PERFORMED_BY──► (:Artist)
                                              │
                                              └──HAS_GENRE──► (:Genre)
```

### Čvorovi

| Labela | Svojstva | Jedinstveni ključ | Napomena |
|---|---|---|---|
| `User` | `id`, `username`, `display_name` | `id` (isti uuid kao u Postgresu i Cassandri) | kopija iz Postgresa, samo za prikaz u listama i pretragu (`user_search`); lozinka, email i `bio` su samo u Postgresu; avatara nema (frontend ga računa iz `id`) |
| `Song` | `id`, `title`, `album`, `artist_name`, `duration`, `cover_url` | `id` (Deezer ID) | katalog pjesama, **samo iz Deezera** (ista pjesma iz dva servisa bi bila dva čvora, pa bi se lajkovi podijelili); `artist_name` je tekst za prikaz ("JAY-Z, Linkin Park"), vidi odluku 9; `preview` se ne čuva, jer Deezer link ističe za 15 min (backend ga traži pri puštanju: `GET api.deezer.com/track/{id}`) |
| `Artist` | `id`, `name`, `image_url` | `id` | |
| `Genre` | `name` | `name` | |

### Veze

| Veza | Svojstva | Značenje | Koristi se za |
|---|---|---|---|
| `(User)-[:FOLLOWS]->(User)` | `since` | korisnik prati korisnika (jednosmjerno, kao Instagram) | N1, N2, N5, N6, fan-out u Cassandri |
| `(User)-[:LIKED]->(Song)` | `at` | korisnik lajkuje pjesmu | N3, N4, N7, N8 |
| `(User)-[:LISTENED]->(Song)` | `count`, `last_at` | korisnik je slušao pjesmu (JEDNA veza sa brojačem) | N1, N3, N4, N7, N8 |
| `(Song)-[:PERFORMED_BY]->(Artist)` | – | izvođač pjesme (može ih biti više) | N8 (zajednički izvođači) |
| `(Song)-[:HAS_GENRE]->(Genre)` | – | žanr pjesme (može ih biti više) | N7, N10 |

---

## 2. Ključne odluke (za odbranu)

1. **Žanr je čvor, a ne svojstvo.** Preko žanra se povezuju stvari (omiljeni žanrovi, pjesme žanra). Pravilo: *ako preko nečega povezuješ, neka bude čvor.*
2. **Slušanje je jedna veza sa brojačem**, a ne veza po svakom slušanju. Svako pojedinačno slušanje je već u Cassandri (`listening_history_by_user`). Grafu treba samo *koliko jako* korisnik voli pjesmu, pa graf ostaje malen, a upiti brzi.
3. **Objave, feed i komentari nisu u grafu.** To su aktivnosti u vremenu (Cassandra). Graf ih ne treba za preporuke.
4. **Lajk postoji u obje baze, sa različitom svrhom:** u Cassandri za listu i brojače, u Neo4j za preporuke. Backend pri svakom lajku piše u obje (dual write). Cassandra je izvor istine. Šta ako jedan od dva upisa ne uspije: odluka 7 i "Dual write" u odjeljku 4.
5. **Specifični tipovi veza** (`LIKED`, `LISTENED`, `FOLLOWS`) umjesto generičke `RELATED {type}`. Neo4j filtrira po tipu bez čitanja svojstava, pa je brže i čitljivije.
6. **Supernode:** žanr "rock" ili "pop" može imati desetine hiljada pjesama. Upiti preporuka zato **ne prolaze kroz** žanr (idu preko korisnika i pjesama). Kroz žanr ide samo N10. `LIMIT` tu ne pomaže mnogo: `ORDER BY likes` mora prvo prebrojati lajkove **svih** pjesama žanra, pa tek onda uzeti 30.
   - Kod nas je to u redu: katalog ima ~1000 pjesama, pa žanr ima najviše nekoliko stotina.
   - Za veliki katalog: popularnost bi se čuvala kao svojstvo `Song.like_count` (povećava se pri lajku) sa indeksom, pa bi `ORDER BY` čitao indeks umjesto da broji veze. Isto važi za N11.
   - **I popularna pjesma je supernode.** N3 i N4 idu preko pjesama do drugih korisnika, pa pjesma koju voli 10.000 ljudi znači 10.000 koraka. Sa ~100 seed korisnika to je nebitno. U velikom sistemu bi se takve pjesme preskakale ili bi se uzimao samo uzorak njihovih fanova. Uz to, one malo govore o ukusu, jer ih vole svi.
7. **ACID važi unutar jedne baze, ne između baza.** Unutar Neo4j upis ne može ostati "na pola" (npr. `MERGE` veze se izvrši cijeli ili nikako). Ali akcija koja piše u dvije baze (lajk: Cassandra + Neo4j, registracija: Postgres + Neo4j) **nema zajedničku transakciju**: ako drugi upis ne uspije, baze se razlikuju. To je **eventual consistency**, a pravila kako se baze usklađuju su u odjeljku 4 ("Dual write").
8. **Index-free adjacency:** upiti tipa "prijatelji prijatelja" ili "ko voli iste pjesme kao ja" obilaze samo susjedne veze, bez JOIN-ova. Brzina ne zavisi od veličine cijele baze, nego od broja veza koje se obiđu (zato su supernodeovi iz odluke 6 jedini izuzetak).
9. **Izvođač je i čvor i tekst na pjesmi, sa različitom svrhom.** `Song.artist_name` ("JAY-Z, Linkin Park") služi za prikaz, pretragu i kopiranje u objavu u Cassandri. Čvor `Artist` služi za povezivanje (N8: zajednički izvođači), jer je Linkin Park isti čvor u svim svojim pjesmama, a tekst "JAY-Z, Linkin Park" nije jednak tekstu "Linkin Park".
   - Bez teksta na pjesmi, upiti bi radili `MATCH (s)-[:PERFORMED_BY]->(a)`, pa bi pjesma sa dva izvođača izašla **dvaput**, a `LIMIT 25` bi brojao redove umjesto pjesama.
   - Dupliranje nije rizično: korisnici dijele samo pjesme iz kataloga, a katalog se ne mijenja. Oba podatka upisuje ista seed skripta.
   - `album` je svojstvo, a ne čvor, jer se preko albuma ništa ne povezuje.
10. **Profil korisnika je u Postgresu, a `User` u grafu je samo kopija za prikaz.** Postgres je izvor istine za nalog i profil (`username`, `display_name`, `bio`). Neo4j kopira samo `username` i `display_name`, koje prikazuju liste (N1, N3, N5) i traži `user_search`. `bio` se prikazuje samo na profilu, preko kojeg se ništa ne povezuje, pa ostaje samo u Postgresu. Stranica profila zato čita iz sve tri baze: Postgres (ime, bio), Neo4j (pratioci, ukus: N6, N7), Cassandra (brojači: `user_stats`).

---

## 3. Upiti za čitanje

Upiti su testirani ručno na malim probnim grafovima (3–5 korisnika, u transakciji koja se poništi), što provjerava da su ispravni. Da li daju **smislene** preporuke provjerava se na seed podacima (PLAN 3.7). `$parametri` šalje backend.

### N1: Koga pratim i kad je zadnji put slušao (za "Ko trenutno sluša")
```cypher
MATCH (:User {id: $userId})-[:FOLLOWS]->(f:User)-[r:LISTENED]->(:Song)
RETURN f.id AS id, f.username AS username, f.display_name AS display_name,
       max(r.last_at) AS last_at
ORDER BY last_at DESC
LIMIT 20
```
Backend ovo spoji sa `now_listening_by_user` iz Cassandre: ko je u toj tabeli, sluša **sada** (prikaže se pjesma), a za ostale se prikaže `last_at` ("prije 2h"). Cassandra to ne može sama, jer njeni redovi ističu nakon 5 min.
Ko nikad ništa nije slušao, ne pojavljuje se u traci.

### N2: Ko prati korisnika (za fan-out u Cassandri)
```cypher
MATCH (:User {id: $userId})<-[:FOLLOWS]-(f:User)
RETURN f.id AS id
```
Koristi se pri objavi pjesme i pri slušanju: svakom pratiocu se upisuje red u `feed_by_user` ili `now_listening_by_user`. Objava se upisuje i u feed samog autora (backend ga doda na listu).

### N3: Ljudi sličnog ukusa (Jaccard sličnost)
```
sličnost = zajedničke pjesme / sve pjesme koje voli bar jedan od nas dvoje
```
```cypher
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
```
Primjer iz testa: Amar voli {Numb, Faint, Hotel California}, Lejla {Numb, Faint, Hotel California, Karma Police} → 3 / 4 = **75%**.

**Zašto `UNWIND`:** upit kreće od mojih pjesama i ide samo do korisnika koji su povezani s njima. Verzija `MATCH (other:User)-[...]->(s) WHERE s IN mine` nema početnu tačku, pa Neo4j pročita **cijeli katalog pjesama** i tek onda filtrira listom. `PROFILE` stare verzije pokazuje `NodeByLabelScan` na `Song` + `Filter s IN mine`, a nove samo `NodeUniqueIndexSeek` na mene i `Expand` po vezama. Rezultat je isti.

### N4: Preporuke pjesama, "Tvoj sedmični mix" (collaborative filtering)
Ideja: nađi korisnike koji vole iste pjesme kao ja, pa preporuči ono što oni vole, a ja još ne. Korisnici sa više zajedničkih pjesama imaju veću težinu.
```cypher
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
```
**Zašto `WITH DISTINCT other, common, rec`:** ako je drugi korisnik pjesmu i lajkovao i slušao, `[:LIKED|LISTENED]` nađe **dvije** veze, pa bi `sum(common)` njegov glas brojao dvaput. Tako bi pjesma koju jedan korisnik i lajkuje i sluša prestigla pjesmu koju vole dvojica. `DISTINCT` svodi to na jedan red po paru (korisnik, pjesma): svaki sličan korisnik glasa za pjesmu jednom, sa težinom `common`.

**Hladan start:** novi korisnik bez lajkova nema sličnih korisnika, pa N4 vraća prazno. Tada backend vraća najpopularnije pjesme (N11).

### N5: Koga da pratim (prijatelji prijatelja)
```cypher
MATCH (me:User {id: $userId})-[:FOLLOWS]->(f:User)-[:FOLLOWS]->(fof:User)
WHERE fof <> me AND NOT (me)-[:FOLLOWS]->(fof)
RETURN fof.id AS id, fof.username AS username,
       count(DISTINCT f) AS mutual, collect(DISTINCT f.username)[..3] AS via
ORDER BY mutual DESC
LIMIT 10
```
Na ekranu "Ljudi sličnog ukusa" mogu se spojiti N3 i N5.

### N6: Broj pratilaca i praćenih
```cypher
MATCH (u:User {id: $userId})
RETURN COUNT { (u)<-[:FOLLOWS]-() } AS followers,
       COUNT { (u)-[:FOLLOWS]->() } AS following
```

### N7: Muzički ukus (omiljeni žanrovi)
Lajk vrijedi 3 boda, a slušanje onoliko bodova koliko puta je pjesma preslušana, **najviše 10 po pjesmi**.
```cypher
MATCH (u:User {id: $userId})-[r:LIKED|LISTENED]->(:Song)-[:HAS_GENRE]->(g:Genre)
WITH g, sum(CASE
              WHEN type(r) = 'LIKED' THEN 3
              WHEN r.count > 10      THEN 10
              ELSE r.count
            END) AS score
RETURN g.name AS genre, score
ORDER BY score DESC
LIMIT 5
```
Procente za trake na profilu backend računa kao `score / najveći score`.

**Zašto granica 10:** bez nje jedna pjesma na repeatu (npr. 200 slušanja) sama odredi omiljeni žanr. Sa granicom, ukus pokazuje **koliko različitih pjesama** nekog žanra korisnik sluša, a ne koliko puta je pustio jednu. (`min(r.count, 10)` ne radi: `min` je u Cypheru agregatna funkcija, pa se koristi `CASE`.)

### N8: "Vi i haris" (podudaranje dva korisnika)
```cypher
MATCH (a:User {id: $me}), (b:User {id: $other})
CALL (a, b) {
  MATCH (a)-[:LIKED|LISTENED]->(s:Song)<-[:LIKED|LISTENED]-(b)
  RETURN count(DISTINCT s) AS commonSongs
}
CALL (a, b) {
  OPTIONAL MATCH (a)-[:LIKED|LISTENED]->(:Song)-[:PERFORMED_BY]->(ar:Artist)
  WITH b, collect(DISTINCT ar) AS aArtists
  OPTIONAL MATCH (b)-[:LIKED|LISTENED]->(:Song)-[:PERFORMED_BY]->(br:Artist)
  WHERE br IN aArtists
  RETURN count(DISTINCT br) AS commonArtists
}
CALL (a, b) {
  OPTIONAL MATCH (a)-[:FOLLOWS]->(f:User)<-[:FOLLOWS]-(b)
  RETURN count(DISTINCT f) AS commonFriends
}
CALL (a) { OPTIONAL MATCH (a)-[:LIKED|LISTENED]->(s:Song) RETURN count(DISTINCT s) AS na }
CALL (b) { OPTIONAL MATCH (b)-[:LIKED|LISTENED]->(s:Song) RETURN count(DISTINCT s) AS nb }
RETURN commonSongs, commonArtists, commonFriends,
       CASE WHEN na + nb - commonSongs = 0 THEN 0
            ELSE round(100.0 * commonSongs / (na + nb - commonSongs)) END AS match_percent
```
**Zamka pronađena pri testiranju:** zajednički izvođači se računaju u dva koraka (prvo izvođači od `a`, pa koji od njih su i od `b`). Jedan šablon `(a)→(:Song)→(ar)←(:Song)←(b)` bi izostavio izvođača kad oba korisnika vole **istu** pjesmu, jer Neo4j u jednom šablonu ne dozvoljava da se ista veza (`PERFORMED_BY`) iskoristi dvaput.

### N9: Pretraga (full-text indeks)
```cypher
CALL db.index.fulltext.queryNodes('song_text_search', $query) YIELD node, score
RETURN node.id AS id, node.title AS title, node.artist_name AS artist, node.album AS album, score
ORDER BY score DESC
LIMIT 20
```
- Indeks `song_text_search` je nad `title` **i** `artist_name`: "numb" nađe pjesmu po naslovu, a "linkin" sve pjesme Linkin Parka.
- `$query` je Lucene upit; backend dodaje `*` za pretragu po početku riječi (`numb*`) i uklanja specijalne znakove.
- Isto za izvođače (`artist_search`) i korisnike (`user_search`).

### N10: Pjesme žanra, najpopularnije prve
```cypher
MATCH (:Genre {name: $genre})<-[:HAS_GENRE]-(s:Song)
RETURN s.id AS id, s.title AS title, s.artist_name AS artist,
       COUNT { (s)<-[:LIKED]-() } AS likes
ORDER BY likes DESC
LIMIT 30
```

### N11: Najpopularnije pjesme (hladan start za N4)
```cypher
MATCH (s:Song)
RETURN s.id AS id, s.title AS title, s.artist_name AS artist, s.album AS album,
       COUNT { (s)<-[:LIKED]-() } AS likes
ORDER BY likes DESC
LIMIT 25
```
- Čita cijeli katalog, što je za ~1000 pjesama zanemarljivo (vidi odluku 6 za veliki katalog).
- Zašto ne Cassandra: `song_stats` ima brojače, ali Cassandra ne može sortirati po vrijednosti kolone, nego samo po clustering ključu.

---

## 4. Upisi (akcije)

| Akcija | Cypher | Napomena |
|---|---|---|
| **Registracija** | `MERGE (u:User {id: $id}) SET u.username = $username, u.display_name = $displayName` | nakon upisa u Postgres |
| **Prijava** | isti `MERGE` kao pri registraciji | samopopravka: ako upis čvora pri registraciji nije uspio, prijava ga napravi (vidi "Dual write") |
| **Izmjena profila** | `MATCH (u:User {id: $me}) SET u.display_name = $displayName` | samo ako se promijenio `display_name`; `bio` je samo u Postgresu. `username` se ne mijenja (kopiran je u Cassandru) |
| **Zaprati** | `MATCH (a:User {id: $me}), (b:User {id: $other}) MERGE (a)-[r:FOLLOWS]->(b) ON CREATE SET r.since = datetime()` | `MERGE` sprečava duplo praćenje; zatim Cassandra: dopuni feed |
| **Otprati** | `MATCH (:User {id: $me})-[r:FOLLOWS]->(:User {id: $other}) DELETE r` | zatim Cassandra: očisti feed |
| **Lajkuj pjesmu** | `MATCH (u:User {id: $me}), (s:Song {id: $songId}) MERGE (u)-[r:LIKED]->(s) ON CREATE SET r.at = datetime()` | + Cassandra (vidi `cassandra-model.md`) |
| **Ukloni lajk** | `MATCH (:User {id: $me})-[r:LIKED]->(:Song {id: $songId}) DELETE r` | + Cassandra |
| **Pusti pjesmu** | vidi ispod | + Cassandra |
| **Uvoz kataloga** | `MERGE` za `Song`, `Artist`, `Genre` i veze | seed skripta; na `Song` upisuje i `album` i `artist_name` (svi izvođači spojeni sa ", ", istim redom kao veze `PERFORMED_BY`) |

Slušanje: jedna veza, brojač se povećava.
```cypher
MATCH (u:User {id: $me}), (s:Song {id: $songId})
MERGE (u)-[r:LISTENED]->(s)
  ON CREATE SET r.count = 1, r.last_at = datetime()
  ON MATCH  SET r.count = r.count + 1, r.last_at = datetime()
```

### Dual write: kad akcija piše u dvije baze

| Akcija | 1. izvor istine | 2. kopija |
|---|---|---|
| Registracija, prijava, izmjena `display_name` | Postgres | Neo4j `User` |
| Lajk / unlike pjesme | Cassandra | Neo4j `LIKED` |
| Pusti pjesmu | Cassandra | Neo4j `LISTENED` |
| Zaprati / otprati | Neo4j `FOLLOWS` | Cassandra `feed_by_user` (i `now_listening_by_user` pri otpraćivanju) |

Kod praćenja je smjer obrnut: ko koga prati zna samo Neo4j, a feed u Cassandri je izvedena kopija. Koraci su u `cassandra-model.md`, "Praćenje i feed".

Ne postoji transakcija preko dvije baze, pa backend poštuje ova pravila:

1. **Redoslijed: prvo izvor istine, pa kopija.** Ako prvi upis ne uspije, korisnik dobije grešku i nigdje ništa nije upisano.
2. **Ponovni pokušaj za kopiju (2–3 puta).** Upisi u Neo4j su `MERGE` (ili `DELETE` veze), a dopuna i čišćenje feeda u Cassandri su `INSERT` i `DELETE` po istom ključu, pa je ponavljanje bezbjedno: drugi put ne naprave duplikat. Ako ni tada ne uspije, backend zapiše grešku u log, a korisniku vrati uspjeh, jer je izvor istine upisan.
   - Izuzetak: `LISTENED` radi `count + 1`. Ako je prvi pokušaj uspio, a odgovor se izgubio, slušanje se izbroji dvaput. Prihvatljivo, jer brojač služi samo kao težina u preporukama.
3. **Samopopravka korisnika pri prijavi** (`MERGE` čvora `User`). Bez toga bi korisnik bez čvora mogao da radi sve, a svaki `MATCH (u:User {id: $me}) ... MERGE` bi **tiho ne uradio ništa** (nema greške, samo nema upisa).

Šta ako baze ipak ostanu različite: posljedica je samo da preporuke ne vide jedan lajk ili slušanje, ili da feed privremeno nema (ili još ima) objave nekog autora, najduže 30 dana zbog TTL-a. Veze `LIKED` i `LISTENED` su **izveden podatak**, pa se uvijek mogu ponovo izgraditi iz Cassandre (`liked_songs_by_user`, `listening_history_by_user`). U produkciji bi se umjesto ponovnog pokušaja koristio **outbox pattern** ili red poruka (npr. Kafka): događaj "lajk" se upiše jednom, a svaka baza ga obradi sama, uz garanciju da neće biti izgubljen.

---

## 5. Bonus: Graph Data Science (GDS)

Plugin je već uključen u Docker. Ako ostane vremena, isti zadaci se mogu riješiti gotovim algoritmima:

| Algoritam | Zamjena za | Primjer |
|---|---|---|
| `gds.nodeSimilarity` | N3 (Jaccard) | slični korisnici nad cijelim grafom odjednom |
| `gds.pageRank` | – | najuticajniji korisnici (koga najviše prate uticajni ljudi) |
| `gds.louvain` | – | zajednice korisnika istog ukusa |

```cypher
CALL gds.graph.project('ukus', ['User', 'Song'], ['LIKED', 'LISTENED']);
CALL gds.nodeSimilarity.stream('ukus')
YIELD node1, node2, similarity
RETURN gds.util.asNode(node1).username AS u1, gds.util.asNode(node2).username AS u2, similarity
ORDER BY similarity DESC LIMIT 10;
```
