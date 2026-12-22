# Muzička aplikacija: Cassandra + Neo4j

Projekat iz predmeta **Napredne baze podataka**.

| Komponenta | Uloga |
|---|---|
| **Cassandra** | aktivnosti korisnika, feed, lajkovi, komentari, istorija slušanja |
| **Neo4j** | društvene veze, muzička interesovanja, preporuke |
| **PostgreSQL** | korisnički nalozi |
| **FastAPI** | REST API (backend) |
| **React** | web interfejs (frontend, kasnije) |

## Pokretanje

Potrebno: Docker Desktop.

```powershell
copy .env.example .env      # samo prvi put
docker compose up -d --build
```

Prvo pokretanje traje nekoliko minuta (preuzimanje image-a, Cassandra se pali ~1 min).

## Provjera

| Šta | Adresa / komanda |
|---|---|
| Health check | http://localhost:8000/health |
| API dokumentacija (Swagger) | http://localhost:8000/docs |
| Neo4j Browser | http://localhost:7474 (neo4j / lozinka iz `.env`) |
| Cassandra konzola | `docker exec -it music-cassandra cqlsh` |
| Postgres konzola | `docker exec -it music-postgres psql -U music -d music` |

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
```

**Pravilo za tim:** svaka promjena strukture baze ide u skripte u `db/`, nikad samo ručno.
