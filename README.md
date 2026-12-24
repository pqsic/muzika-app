# Muzička aplikacija: Cassandra + Neo4j + PostgreSQL

Projekat iz predmeta **Napredne baze podataka**.

| Komponenta | Uloga |
|---|---|
| **Cassandra** | aktivnosti korisnika, feed, lajkovi, komentari, istorija slušanja |
| **Neo4j** | društvene veze, muzička interesovanja, preporuke |
| **PostgreSQL** | korisnički nalozi |
| **FastAPI** | REST API (backend) |
| **React** | web interfejs (frontend) |

## Prije pokretanja

- **Docker Desktop**, sa najmanje **4 GB RAM-a** za Docker (Cassandra i Neo4j zajedno traže dosta memorije).
- **Slobodni portovi:** 3000, 8000, 7474, 7687, 9042, 5432. Ako je lokalno instaliran Postgres, port 5432 je zauzet, pa ga treba ugasiti.
- **Internet** za prvo pokretanje (Docker image-i, Neo4j pluginovi, paketi) i za zvuk (isječke pjesama daje Deezer). Testni podaci se pune bez interneta.

## Pokretanje

```powershell
copy .env.example .env                                # Windows (Mac/Linux: cp .env.example .env)
docker compose up -d --build                          # prvi put traje nekoliko minuta
docker compose exec backend python -m seed.seed       # testni podaci (~15 s)
```

Zatim otvori **http://localhost:3000** i prijavi se: `amar` / `muzika123`.

Svi testni nalozi (npr. `amar`, `haris`, `ena`) imaju lozinku `muzika123`, a može se napraviti i novi nalog.
Prijava važi za taj tab, pa dva taba mogu biti dva korisnika.

## Testni podaci

```powershell
docker compose exec backend python -m seed.seed           # napuni prazne baze
docker compose exec backend python -m seed.seed --reset   # OBRIŠE SVE podatke pa napuni ponovo
docker compose exec backend python -m seed.live           # tridesetak ljudi "upravo sluša" (traka na početnoj, traje 5 min)
docker compose exec backend python -m seed.live --stay    # isto, pa svakih par sekundi neko pusti pjesmu (Ctrl+C za kraj)
docker compose exec backend python -m seed.check          # da li se baze slažu i da li su preporuke smislene
```

- Traka "Ko trenutno sluša" pokazuje samo zadnjih 5 minuta, pa se neposredno prije demonstracije pokreće `seed.live --stay`.
- Objave u feedu ističu nakon 30 dana. Ako je feed prazan jer su podaci stariji od toga, pokreni `seed.seed --reset`.

## Provjera

| Šta | Adresa / komanda |
|---|---|
| Aplikacija | http://localhost:3000 |
| Health check | http://localhost:8000/health |
| API dokumentacija (Swagger) | http://localhost:8000/docs |
| Neo4j Browser | http://localhost:7474 (neo4j / lozinka iz `.env`) |
| Cassandra konzola | `docker exec -it music-cassandra cqlsh` |
| Postgres konzola | `docker exec -it music-postgres psql -U music -d music` |

### Isprobavanje API-ja

Na http://localhost:8000/docs klikni **Authorize** i prijavi se (npr. `amar` / `muzika123`; ostala polja ostavi prazna).
Zatim otvori endpoint i klikni **Try it out**.

## Korisne komande

```powershell
docker compose ps                 # status servisa
docker compose logs -f backend    # logovi backenda
docker compose down               # ugasi (podaci ostaju)
docker compose down -v            # ugasi i OBRIŠI podatke (čist početak)
```

## Struktura

```
docker-compose.yml         svi servisi (tri baze, backend, frontend)
.env.example               šablon podešavanja (lozinke baza, JWT_SECRET)
db/
  cassandra/schema.cql     keyspace i tabele (izvršava cassandra-init kontejner)
  neo4j/schema.cypher      constraints i indeksi (izvršava backend pri pokretanju)
  postgres/01_schema.sql   tabele (izvršava Postgres pri prvom pokretanju)
backend/
  app/main.py              FastAPI aplikacija
  app/config.py            podešavanja iz .env
  app/db/                  konekcije na baze
  app/routers/             endpointi (adrese)
  app/services.py          akcije koje pišu u više baza
  app/repositories/        upiti, po jedan fajl za svaku bazu
  app/security.py          lozinke (bcrypt) i tokeni (JWT)
  app/deps.py              ko je prijavljen, 404 ako nešto ne postoji
  app/schemas.py           oblik podataka u JSON-u
frontend/app/
  src/                     React aplikacija (TypeScript)
  nginx.conf               u Dockeru: služi aplikaciju i prosljeđuje API pozive backendu
seed/
  catalog.json             katalog pjesama (iz Deezera)
  fetch_catalog.py         ponovo preuzima katalog iz Deezera (nije potrebno za pokretanje)
  seed.py                  puni sve tri baze
  live.py                  simulira ljude koji upravo slušaju (za demonstraciju)
  check.py                 provjerava podatke i preporuke
```

## Razvoj frontenda

Kontejner sadrži gotovu verziju, pa se izmjene vide tek poslije `docker compose up -d --build frontend`.
Dok se radi na kodu zgodniji je hot reload (potreban Node.js):

```powershell
cd frontend/app
npm install                 # samo prvi put
npm run dev                 # http://localhost:5173
```
