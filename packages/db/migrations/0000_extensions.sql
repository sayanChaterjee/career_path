-- pgvector: skill embeddings for taxonomy matching (Phase 1)
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
-- pg_trgm: fuzzy matching of skill names and aliases (Phase 1)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
