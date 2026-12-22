// =====================================================================
//  Neo4j šema: muzička društvena mreža "vinyl"
//  Detaljno obrazloženje i upiti: docs/neo4j-model.md
//
//  Backend izvršava ovaj fajl pri pokretanju (naredbe razdvojene tačka-zarezom).
//  IF NOT EXISTS = bezbjedno ponavljanje.
//  NAPOMENA: ne pisati tačka-zarez u komentarima (backend dijeli fajl po njemu).
// =====================================================================

// ---------- Jedinstveni ključevi (constraint automatski pravi i indeks) ----------

CREATE CONSTRAINT user_id IF NOT EXISTS
  FOR (u:User) REQUIRE u.id IS UNIQUE;

CREATE CONSTRAINT song_id IF NOT EXISTS
  FOR (s:Song) REQUIRE s.id IS UNIQUE;

CREATE CONSTRAINT artist_id IF NOT EXISTS
  FOR (a:Artist) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT genre_name IF NOT EXISTS
  FOR (g:Genre) REQUIRE g.name IS UNIQUE;

CREATE CONSTRAINT playlist_id IF NOT EXISTS
  FOR (p:Playlist) REQUIRE p.id IS UNIQUE;

// ---------- Obični indeksi ----------

CREATE INDEX user_username IF NOT EXISTS
  FOR (u:User) ON (u.username);

// ---------- Full-text indeksi za pretragu (N9) ----------

// Pjesme se traže po naslovu I po izvođaču ("linkin" nađe pjesme Linkin Parka).
// Stari indeks song_search je bio samo nad naslovom. IF NOT EXISTS ne mijenja
// postojeći indeks, pa se stari briše, a novi ima drugo ime.
DROP INDEX song_search IF EXISTS;

CREATE FULLTEXT INDEX song_text_search IF NOT EXISTS
  FOR (s:Song) ON EACH [s.title, s.artist_name];

CREATE FULLTEXT INDEX artist_search IF NOT EXISTS
  FOR (a:Artist) ON EACH [a.name];

CREATE FULLTEXT INDEX user_search IF NOT EXISTS
  FOR (u:User) ON EACH [u.username, u.display_name];
