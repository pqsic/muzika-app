
CREATE KEYSPACE IF NOT EXISTS music
  WITH replication = {'class': 'SimpleStrategy', 'replication_factor': 1};

USE music;

-- Testna tabela za /health provjeru
CREATE TABLE IF NOT EXISTS healthcheck (
    id         text PRIMARY KEY,
    checked_at timestamp
);


-- =====================================================================
--  POČETNA
-- =====================================================================

-- T1  Q1: Ko od ljudi koje pratim je slušao nešto u zadnjih 5 minuta
--     Ladica = korisnik koji gleda; jedan red po prijatelju (upsert)
CREATE TABLE IF NOT EXISTS now_listening_by_user (
    user_id        uuid,
    friend_id      uuid,
    friend_name    text,
    song_id        text,
    song_title     text,
    artist_name    text,
    started_at     timestamp,
    PRIMARY KEY ((user_id), friend_id)
) WITH default_time_to_live = 300;

-- T2  Q2: Feed: moje objave i objave ljudi koje pratim, najnovije prvo
--     Fan-out on write: objava se kopira u feed svakog pratioca i samog autora
--     Zaprati = dopuni feed iz posts_by_user (TTL = 30 dana minus starost objave)
--     Otprati = obriši objave tog autora iz feeda
CREATE TABLE IF NOT EXISTS feed_by_user (
    user_id        uuid,
    post_id        timeuuid,
    author_id      uuid,
    author_name    text,
    song_id        text,
    song_title     text,
    artist_name    text,
    album_name     text,
    cover_url      text,
    genres         set<text>,
    caption        text,
    PRIMARY KEY ((user_id), post_id)
) WITH CLUSTERING ORDER BY (post_id DESC)
  AND default_time_to_live = 2592000;          -- 30 dana

-- T14 Q14: Da li objava postoji i ko joj je autor
--     Lajk, komentar i brisanje dobiju samo id objave, a u T6 je autor ključ particije.
--     Brisanje objave = LWT ovdje (IF author_id = ?): samo autor, i samo jednom.
--     Postojanje se ne čita iz T3: obrisan counter se ne smije ponovo koristiti,
--     a zakašnjelo +1 bi "vratilo" obrisanu objavu.
CREATE TABLE IF NOT EXISTS posts_by_id (
    post_id    timeuuid PRIMARY KEY,
    author_id  uuid
);

-- T3  Q3: Broj lajkova i komentara jedne objave
--     Counter tabela: osim ključa smije imati SAMO counter kolone.
--     Objava bez lajkova i komentara ovdje nema red (backend tada prikaže 0)
CREATE TABLE IF NOT EXISTS post_stats (
    post_id        timeuuid PRIMARY KEY,
    like_count     counter,
    comment_count  counter
);

-- T4  Q4: Koje od ovih objava sam JA lajkovao (puno/prazno srce)
--     Čita se sa IN (...) nad objavama sa ekrana: jedna particija
--     Služi i za sprečavanje duplog lajka (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS post_likes_by_user (
    user_id   uuid,
    post_id   timeuuid,
    liked_at  timestamp,
    PRIMARY KEY ((user_id), post_id)
);

-- T15 Q15: Ko je lajkovao objavu (lista "Sviđa se")
--     Obrnuto od T4: pri brisanju objave odavde se zna čije lajkove iz T4 treba obrisati
CREATE TABLE IF NOT EXISTS likes_by_post (
    post_id    timeuuid,
    user_id    uuid,
    username   text,
    liked_at   timestamp,
    PRIMARY KEY ((post_id), user_id)
);

-- T5  Q5: Komentari na objavu, najstariji prvi (kao razgovor)
--     Čita se ORDER BY comment_id DESC (najnovija strana), a backend je okrene;
--     starije strane: comment_id < zadnji viđeni
CREATE TABLE IF NOT EXISTS comments_by_post (
    post_id        timeuuid,
    comment_id     timeuuid,
    author_id      uuid,
    author_name    text,
    text           text,
    PRIMARY KEY ((post_id), comment_id)
) WITH CLUSTERING ORDER BY (comment_id ASC);


-- =====================================================================
--  PROFIL
-- =====================================================================

-- T6  Q6: Objave jednog korisnika (tab "Objave"), najnovije prve
--     Trajni zapis objave (za razliku od feeda nema TTL)
CREATE TABLE IF NOT EXISTS posts_by_user (
    author_id      uuid,
    post_id        timeuuid,
    song_id        text,
    song_title     text,
    artist_name    text,
    album_name     text,
    cover_url      text,
    genres         set<text>,
    caption        text,
    PRIMARY KEY ((author_id), post_id)
) WITH CLUSTERING ORDER BY (post_id DESC);

-- T7  Q7: Pjesme koje je korisnik lajkovao (tab "Lajkovano"), najnovije prve
CREATE TABLE IF NOT EXISTS liked_songs_by_user (
    user_id      uuid,
    liked_at     timestamp,
    song_id      text,
    song_title   text,
    artist_name  text,
    cover_url    text,
    PRIMARY KEY ((user_id), liked_at, song_id)
) WITH CLUSTERING ORDER BY (liked_at DESC, song_id ASC);

-- T8  Q8: Da li sam lajkovao ove pjesme (srce u pretrazi, plejeru)
--     + sprečava dupli lajk (IF NOT EXISTS)
--     + čuva liked_at, bez kojeg ne bismo mogli obrisati red iz T7 (unlike)
CREATE TABLE IF NOT EXISTS song_likes_by_user (
    user_id   uuid,
    song_id   text,
    liked_at  timestamp,
    PRIMARY KEY ((user_id), song_id)
);

-- T9  Q9: Istorija slušanja (tab "Nedavno slušano"), najnovije prvo
--     Bucket po mjesecu: particija ne raste beskonačno
CREATE TABLE IF NOT EXISTS listening_history_by_user (
    user_id      uuid,
    month        text,          -- npr. '2026-12'
    play_id      timeuuid,
    song_id      text,
    song_title   text,
    artist_name  text,
    cover_url    text,
    PRIMARY KEY ((user_id, month), play_id)
) WITH CLUSTERING ORDER BY (play_id DESC);

-- T10 Q10: Brojevi na profilu (lajkova, preslušano, objava)
CREATE TABLE IF NOT EXISTS user_stats (
    user_id      uuid PRIMARY KEY,
    like_count   counter,
    play_count   counter,
    post_count   counter
);


-- =====================================================================
--  PJESME
-- =====================================================================

-- T11 Q11: Broj lajkova i preslušavanja pjesme
CREATE TABLE IF NOT EXISTS song_stats (
    song_id      text PRIMARY KEY,
    like_count   counter,
    play_count   counter
);


-- =====================================================================
--  PLEJ-LISTE
-- =====================================================================

-- T12 Q12: Plej-liste jednog korisnika (tab na profilu), najnovije prve
CREATE TABLE IF NOT EXISTS playlists_by_user (
    user_id       uuid,
    playlist_id   timeuuid,
    name          text,
    PRIMARY KEY ((user_id), playlist_id)
) WITH CLUSTERING ORDER BY (playlist_id DESC);

-- T13 Q13: Jedna plej-lista sa pjesmama: jedna particija
--     STATIC kolone (ime, vlasnik) postoje jednom po listi, a ne uz svaku pjesmu
--     song_id u ključu = ista pjesma ne može dvaput. Redoslijed (added_at) sortira
--     backend, jer lista ima najviše 200 pjesama
CREATE TABLE IF NOT EXISTS songs_by_playlist (
    playlist_id   timeuuid,
    name          text static,
    owner_id      uuid static,
    owner_name    text static,
    song_id       text,
    song_title    text,
    artist_name   text,
    album_name    text,
    cover_url     text,
    added_at      timestamp,
    PRIMARY KEY ((playlist_id), song_id)
);
