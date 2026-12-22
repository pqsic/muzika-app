-- Izvršava se automatski SAMO pri prvom pokretanju (prazan volume).
-- Za ponovno izvršavanje: docker compose down -v

CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL UNIQUE,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT         NOT NULL,
    display_name  VARCHAR(100),
    bio           VARCHAR(300),                 -- samo ovdje, ne kopira se u druge baze
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
