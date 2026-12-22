# Cassandra model podataka

Cassandra u aplikaciji čuva **aktivnosti korisnika**: objave, feed, lajkove, komentare, istoriju slušanja i brojače.
Model je napravljen **prema upitima** (query-driven): prvo su popisani upiti ekrana, pa je za svaki napravljena tabela koja ga odgovara **čitanjem jedne particije**.

CQL: [`db/cassandra/schema.cql`](../db/cassandra/schema.cql)

---

## 1. Upiti (access patterns)

| # | Ekran | Upit | Tabela |
|---|---|---|---|
| Q1 | Početna | Ko od ljudi koje pratim je slušao nešto u zadnjih 5 min | `now_listening_by_user` |
| Q2 | Početna | Moje objave i objave ljudi koje pratim, najnovije prve | `feed_by_user` |
| Q3 | Početna, Profil | Broj lajkova i komentara objave | `post_stats` |
| Q4 | Početna, Profil | Koje od prikazanih objava sam ja lajkovao | `post_likes_by_user` |
| Q5 | Početna | Komentari na objavu, najstariji prvi | `comments_by_post` |
| Q6 | Profil | Objave korisnika, najnovije prve | `posts_by_user` |
| Q7 | Profil | Pjesme koje je korisnik lajkovao, najnovije prve | `liked_songs_by_user` |
| Q8 | Pretraga, plejer | Da li sam lajkovao ove pjesme | `song_likes_by_user` |
| Q9 | Profil | Nedavno slušane pjesme, najnovije prve | `listening_history_by_user` |
| Q10 | Profil | Broj lajkova, preslušavanja i objava korisnika | `user_stats` |
| Q11 | Pretraga, pjesma | Broj lajkova i preslušavanja pjesme | `song_stats` |

Šta NIJE u Cassandri: ko koga prati, broj pratilaca, muzički ukus, preporuke i pretraga su u **Neo4j**; nalozi i lozinke su u **Postgresu**.

---

## 2. Tabele

Legenda: **K** = partition key (u koju "ladicu" ide red), **C** = clustering (redoslijed i jedinstvenost unutar ladice).

### T1 `now_listening_by_user` (Q1: Ko trenutno sluša)
```
Partition key: user_id          → korisnik koji GLEDA Početnu
Clustering:    friend_id        → jedan red po prijatelju; nova pjesma PREPIŠE staru (upsert)
Kolone:        friend_name, song_id, song_title, artist_name, started_at
TTL:           300 s (5 min); pri svakom prepisivanju kreće ispočetka
Raste li?      ne; najviše onoliko redova koliko pratiš aktivnih ljudi
```
- Puni se **fan-out on write**: kad X pusti pjesmu, upis ide u particiju svakog X-ovog pratioca (listu daje Neo4j).
- Redoslijed po `friend_id` nije smislen, pa backend sortira po `started_at` (malo redova).
- Ko nije u tabeli, ne sluša ništa u zadnjih 5 min. Za njega se prikazuje "prije 2h", a to vrijeme daje Neo4j (N1: `LISTENED.last_at`), jer su ovdje stari redovi već istekli.

```sql
SELECT * FROM now_listening_by_user WHERE user_id = ?;
```

### T2 `feed_by_user` (Q2: Feed)
```
Partition key: user_id          → korisnik koji GLEDA feed
Clustering:    post_id DESC     → timeuuid: sadrži vrijeme (redoslijed) i uvijek je jedinstven
Kolone:        author_*, song_*, artist_name, album_name, cover_url, genres, caption
TTL:           30 dana; starije objave i dalje postoje u posts_by_user
Raste li?      ne; TTL drži feed na zadnjih 30 dana
```
- Brojevi lajkova i komentara **nisu** ovdje: mijenjaju se stalno, a objava je kopirana u mnogo feedova (→ T3).
- Isti `post_id` u svim kopijama, pa lajk ili komentar iz bilo kojeg feeda ide na istu objavu.
- Objava se upisuje i u feed **samog autora**, pa svoju objavu vidi na Početnoj i nakon osvježavanja.
- Kad nekoga zapratim ili otpratim, feed se dopuni ili očisti (vidi "Praćenje i feed" u odjeljku 3).

```sql
SELECT * FROM feed_by_user WHERE user_id = ? LIMIT 20;                    -- prva strana
SELECT * FROM feed_by_user WHERE user_id = ? AND post_id < ? LIMIT 20;    -- "učitaj još"
```

### T3 `post_stats` (Q3: Brojači objave)
```
Partition key: post_id
Kolone:        like_count (counter), comment_count (counter)
```
- Red se pravi **zajedno sa objavom** (`+ 0`). Po njemu backend zna da objava postoji prije lajka ili komentara, jer se `posts_by_user` ne može čitati samo po `post_id`.
- Counter tabela smije imati **samo** ključ i counter kolone. Counter se ne upisuje, nego samo povećava ili smanjuje.

```sql
UPDATE post_stats SET like_count = like_count + 1 WHERE post_id = ?;
SELECT * FROM post_stats WHERE post_id IN (?, ?, ?);   -- za objave na ekranu
```

### T4 `post_likes_by_user` (Q4: Da li sam lajkovao objavu)
```
Partition key: user_id
Clustering:    post_id
Kolone:        liked_at
```
- Ekran ima npr. 20 objava, pa jednim upitom pitamo za svih 20: `IN` nad clustering kolonom unutar **jedne** particije.
- `INSERT ... IF NOT EXISTS` (lightweight transakcija) sprečava dupli lajk, pa i duplo povećanje brojača.

```sql
SELECT post_id FROM post_likes_by_user WHERE user_id = ? AND post_id IN (?, ?, ?);
```

### T5 `comments_by_post` (Q5: Komentari)
```
Partition key: post_id
Clustering:    comment_id ASC   → timeuuid; najstariji prvi, kao razgovor
Kolone:        author_id, author_name, text
```
```sql
SELECT * FROM comments_by_post WHERE post_id = ? LIMIT 50;
```

### T6 `posts_by_user` (Q6: Objave na profilu)
```
Partition key: author_id        → čiji je profil
Clustering:    post_id DESC
Kolone:        song_*, artist_name, album_name, cover_url, genres, caption
TTL:           nema; ovo je trajni zapis objave
Raste li?      sporo (korisnik objavi nekoliko puta dnevno), pa je u redu
```

### T7 `liked_songs_by_user` (Q7: Tab "Lajkovano")
```
Partition key: user_id
Clustering:    liked_at DESC, song_id   → sortirano po vremenu; song_id osigurava jedinstvenost
Kolone:        song_title, artist_name, cover_url
```

### T8 `song_likes_by_user` (Q8: Da li sam lajkovao pjesmu)
```
Partition key: user_id
Clustering:    song_id
Kolone:        liked_at
```
Zašto posebna tabela, kad T7 već ima iste lajkove?
1. **Drugi upit:** T7 odgovara na "lista mojih lajkova po vremenu", a T8 na "da li sam lajkovao **baš ove** pjesme". U T7 se ne može tražiti po `song_id` bez `liked_at`.
2. **Unlike:** da bi se obrisao red iz T7, treba cijeli ključ, uključujući `liked_at`. T8 čuva `liked_at` za svaku pjesmu. Backend zato vrijeme lajka izračuna jednom i **istu vrijednost** upiše u T7 i T8.
3. **Duplikati:** `IF NOT EXISTS` na T8 sprečava dupli lajk, a `IF liked_at = ?` duplo uklanjanje lajka.

```sql
SELECT liked_at FROM song_likes_by_user WHERE user_id = ? AND song_id = ?;
DELETE FROM song_likes_by_user WHERE user_id = ? AND song_id = ? IF liked_at = ?;
```
Od dva brza klika na "ukloni lajk" samo jedan obriše red, pa se brojač smanji jednom. Uslov po `liked_at` (umjesto `IF EXISTS`) pokriva i slučaj kad je pjesma između čitanja i brisanja ponovo lajkovana: tada se novi lajk ne dira.

### T9 `listening_history_by_user` (Q9: Nedavno slušano)
```
Partition key: (user_id, month)  → bucket po mjesecu, npr. '2026-12'
Clustering:    play_id DESC      → timeuuid; svako slušanje je poseban red
Kolone:        song_id, song_title, artist_name, cover_url
Raste li?      ovo je tabela koja najbrže raste; bez bucketa bi particija rasla zauvijek.
               Sa bucketom: aktivan korisnik ~100 slušanja/dan × 31 dan ≈ 3.100 redova po particiji. OK.
```
- Ekran čita tekući mjesec. Ako ima premalo redova, backend pročita i prethodni.

```sql
SELECT * FROM listening_history_by_user WHERE user_id = ? AND month = '2026-12' LIMIT 30;
```

### T10 `user_stats` i T11 `song_stats` (Q10, Q11: Brojači)
```
user_stats:  user_id → like_count, play_count, post_count   (counter)
song_stats:  song_id → like_count, play_count               (counter)
```

---

## 3. Mapa upisa (akcija → tabele)

Upisi u više tabela se rade iz backenda (paralelno). Counter tabele se ne mogu miješati sa običnim tabelama u istom `BATCH`-u.
Kad akcija piše i u Neo4j, prvo se upisuje Cassandra (izvor istine), pa Neo4j. Izuzetak je praćenje: tu je izvor istine Neo4j, pa ide prvi. Pravila za slučaj kad upis u Neo4j ne uspije su u `neo4j-model.md`, odjeljak "Dual write".

| Akcija | Cassandra | Neo4j |
|---|---|---|
| **Objavi pjesmu** | `posts_by_user` (1 red) · `feed_by_user` (po 1 red za **svakog pratioca i za autora**) · `post_stats` (`+ 0`) · `user_stats.post_count +1` | ko prati autora? |
| **Lajkuj objavu** | `post_likes_by_user` (`IF NOT EXISTS`) → ako je uspjelo: `post_stats.like_count +1` | – |
| **Ukloni lajk objave** | `post_likes_by_user` (`DELETE ... IF EXISTS`) → ako je uspjelo: `post_stats.like_count -1` | – |
| **Komentariši** | `comments_by_post` · `post_stats.comment_count +1` | – |
| **Lajkuj pjesmu** | `song_likes_by_user` (`IF NOT EXISTS`) → ako je uspjelo: `liked_songs_by_user` · `song_stats.like_count +1` · `user_stats.like_count +1` | `MERGE (u)-[:LIKED]->(s)` |
| **Ukloni lajk pjesme** | pročitaj `liked_at` iz `song_likes_by_user` → `DELETE ... IF liked_at = ?` → ako je uspjelo: obriši iz `liked_songs_by_user` · `song_stats.like_count -1` · `user_stats.like_count -1` | ako je uspjelo: `DELETE` veze `LIKED` |
| **Pusti pjesmu** | `listening_history_by_user` · `song_stats.play_count +1` · `user_stats.play_count +1` · `now_listening_by_user` za **svakog pratioca** (TTL 300) | ko prati korisnika? · veza `LISTENED` (brojač) |
| **Zaprati** | `feed_by_user`: kopiraj zadnje objave autora iz `posts_by_user` (do 20, ne starije od 30 dana) | **prvo:** `MERGE` veze `FOLLOWS` |
| **Otprati** | `feed_by_user`: obriši objave tog autora · `now_listening_by_user`: obriši njegov red | **prvo:** `DELETE` veze `FOLLOWS` |

### Praćenje i feed

Fan-out popunjava feed samo u trenutku objave. Bez dopune, onaj koga tek zapratim ne bi imao nijednu objavu u mom feedu, a onaj koga otpratim ostao bi u njemu do 30 dana.

**Zaprati**
```sql
SELECT * FROM posts_by_user WHERE author_id = ? AND post_id > ? LIMIT 20;
INSERT INTO feed_by_user (user_id, post_id, ...) VALUES (?, ?, ...) USING TTL ?;
```
- Granica za `post_id` je najmanji timeuuid za trenutak prije 30 dana (računa ga backend).
- TTL = **30 dana minus starost objave**, da kopija istekne kad i kod ostalih pratilaca. Mora biti veći od 0, jer `TTL 0` u Cassandri znači "nikad ne ističe".
- Ponavljanje je bezbjedno: isti `post_id` prepiše isti red.

**Otprati**
```sql
SELECT post_id FROM posts_by_user WHERE author_id = ? AND post_id > ?;     -- zadnjih 30 dana, bez LIMIT
DELETE FROM feed_by_user WHERE user_id = ? AND post_id IN (?, ?, ?);
DELETE FROM now_listening_by_user WHERE user_id = ? AND friend_id = ?;
```
- `feed_by_user` se ne može brisati po `author_id` (nije u ključu), pa se `post_id`-jevi prvo pročitaju iz `posts_by_user`.

---

## 4. Ključne odluke (za odbranu)

1. **Tabela po upitu + denormalizacija.** Nema JOIN-a, pa svaka tabela sadrži sve što ekran prikazuje (ime autora, naziv pjesme…), iako se podaci ponavljaju.
2. **Fan-out on write** za feed i "ko sluša": upis je skuplji (jedan po pratiocu), ali je čitanje jedna particija. Početna se otvara mnogo češće nego što se objavljuje. Mana: korisnik sa ogromnim brojem pratilaca → mnogo upisa (za njih bi se koristio fan-out on read). Druga mana: feed je kopija, pa se pri praćenju i otpraćivanju mora posebno dopuniti ili očistiti (odjeljak 3).
3. **timeuuid kao clustering:** jedna kolona daje i vremenski redoslijed i jedinstvenost.
4. **TTL:** "ko sluša" nestaje nakon 5 min, a feed nakon 30 dana, bez ručnog brisanja.
5. **Bucket po mjesecu** za istoriju slušanja: particija ostaje ograničene veličine.
6. **Counter tabele odvojene:** Cassandra ne dozvoljava miješanje countera i običnih kolona.
7. **Lightweight transakcije** (`IF NOT EXISTS` / `IF EXISTS` / `IF liked_at = ?`) samo tamo gdje sprečavaju duplo brojanje lajkova. Skupe su (Paxos), pa se ne koriste svuda.
8. **Tombstones:** unlike, otpraćivanje i brisanje ostavljaju tombstone. To se rijetko dešava, pa to nije problem; TTL-ovani podaci se čiste pri compactionu.
9. **Kopira se samo ono što se ne mijenja.** Denormalizacija znači da je isti podatak u mnogo redova (jedna objava u feedu svakog pratioca). Ako bi se taj podatak promijenio, svi ti redovi bi zastarjeli. Zato:
   - `author_name` / `friend_name` je **username**, koji se ne mijenja nakon registracije. `display_name` i `bio` se mogu mijenjati, pa se ne kopiraju ovdje (Postgres, vidi `neo4j-model.md`).
   - Podaci o pjesmi (`song_title`, `artist_name`, `album_name`…) dolaze iz kataloga, a katalog se ne mijenja.
   - **Avatar se ne čuva nigdje:** frontend boju i inicijal računa iz `id` korisnika, pa nema ni slike koja bi zastarjela.
