# Muzička aplikacija: Cassandra + Neo4j

Projekat iz predmeta **Napredne baze podataka**.

| Komponenta | Uloga |
|---|---|
| **Cassandra** | aktivnosti korisnika, feed, lajkovi, komentari, istorija slušanja |
| **Neo4j** | društvene veze, muzička interesovanja, preporuke |
| **PostgreSQL** | korisnički nalozi |
| **FastAPI** | REST API (backend) |
| **React** | web interfejs (frontend) |

## Pokretanje

Potrebno: Docker Desktop.

```powershell
copy .env.example .env      # samo prvi put; upiši svoj JWT_SECRET
docker compose up -d --build
```

Prvo pokretanje traje nekoliko minuta (preuzimanje image-a, Cassandra se pali ~1 min).

## Testni podaci

```powershell
docker compose exec backend python -m seed.seed           # napuni prazne baze (~15 s)
docker compose exec backend python -m seed.seed --playlists  # samo dodaj plej-liste u ranije napunjene baze
docker compose exec backend python -m seed.check          # da li se baze slažu i da li su preporuke smislene
docker compose exec backend python -m seed.seed --reset   # OBRIŠE SVE podatke pa napuni ponovo
```

Svi testni nalozi (npr. `amar`, `haris`, `ena`) imaju lozinku `muzika123`.
Objave u feedu ističu nakon 30 dana, pa prije odbrane treba pokrenuti `--reset`.

## Aplikacija

http://localhost:3000 (pokreće se zajedno sa ostalim, Node.js nije potreban).

Prijavi se testnim nalogom (`amar` / `muzika123`) ili napravi novi.
Prijava važi za taj tab, pa dva taba mogu biti dva korisnika.

### Razvoj frontenda

Kontejner sadrži gotovu verziju, pa se izmjene vide tek poslije `docker compose up -d --build frontend`.
Dok se radi na kodu zgodniji je hot reload (potreban Node.js):

```powershell
cd frontend/app
npm install                 # samo prvi put
npm run dev                 # http://localhost:5173
```

## Provjera

| Šta | Adresa / komanda |
|---|---|
| Aplikacija | http://localhost:3000 |
| Health check | http://localhost:8000/health |
| API dokumentacija (Swagger) | http://localhost:8000/docs |
| Neo4j Browser | http://localhost:7474 (neo4j / lozinka iz `.env`) |
| Cassandra konzola | `docker exec -it music-cassandra cqlsh` |
| Postgres konzola | `docker exec -it music-postgres psql -U music -d music` |

## Isprobavanje API-ja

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
db/
  cassandra/schema.cql     keyspace i tabele (izvršava cassandra-init kontejner)
  neo4j/schema.cypher      constraints (izvršava backend pri pokretanju)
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
seed/
  fetch_catalog.py         preuzima pjesme iz Deezera (samo kad želimo novi katalog)
  catalog.json             katalog pjesama, isti za sve u timu
  seed.py                  puni sve tri baze
  check.py                 provjerava podatke i preporuke
```

**Pravilo za tim:** svaka promjena strukture baze ide u skripte u `db/`, nikad samo ručno.
