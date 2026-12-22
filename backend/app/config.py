"""Podešavanja aplikacije. Vrijednosti se čitaju iz environment varijabli / .env fajla."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Cassandra
    cassandra_host: str = "localhost"
    cassandra_port: int = 9042
    cassandra_keyspace: str = "music"

    # Neo4j
    neo4j_uri: str = "bolt://localhost:7687"
    neo4j_user: str = "neo4j"
    neo4j_password: str

    # Postgres
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "music"
    postgres_user: str = "music"
    postgres_password: str

    # Potpis tokena za prijavu; prazno = nasumičan pri svakom pokretanju
    jwt_secret: str = ""

    # Putanja do foldera sa šemama (u Dockeru je montiran na /code/db)
    db_schema_dir: str = "/code/db"


settings = Settings()
