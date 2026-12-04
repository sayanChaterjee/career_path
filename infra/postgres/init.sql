-- Runs once, when the local Postgres volume is first created.
-- The same extensions are also created by the first Drizzle migration,
-- so hosted databases (Neon) get them too.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
