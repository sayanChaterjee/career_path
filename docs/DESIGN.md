# CareerPath design notes

Decisions made so far, and why. The full reasoning lives in the planning conversation; this file
records the outcome.

## v1 scope

Upload a resume → evidenced skills (each with the resume line it came from) → pick one of ~50 IT
roles → skill gap → shortest career path (recursive SQL) → agent builds a week-by-week plan,
every step grounded in tool results.

Out of scope for v1: manager or staffing view, skill validation (quizzes, GitHub), LangGraph,
scanned PDFs, payments.

## Key decisions

| Decision            | Choice                                                         | Why                                                                                            |
| ------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Frontend vs backend | Next.js is frontend only; Express API is separate              | BullMQ workers need a long-running process; clear API boundary                                 |
| Same-origin proxy   | Next.js `rewrites` `/api/*` → API                              | Auth cookie stays first-party; no CORS                                                         |
| Worker deployment   | One codebase, `ROLE=api\|worker\|all`                          | Free hosting has no separate worker; split is a deploy choice                                  |
| Queue               | BullMQ on Redis, not RabbitMQ                                  | Need retries, backoff, rate limit, dedupe and job status; Redis is already there for the cache |
| Redis instances     | Queue: AOF, `noeviction`. Cache: `allkeys-lru`, no persistence | BullMQ must never lose keys to eviction; the cache must evict                                  |
| Source of truth     | Postgres `extraction_jobs`; Redis only delivers                | Redis can lose ~1 s of writes; a sweeper re-queues stuck jobs                                  |
| Graph storage       | Recursive CTE in Postgres, not Neo4j                           | ~50 roles; one fewer system; benchmark vs precomputed all-pairs paths                          |
| Taxonomy matching   | exact alias → `pg_trgm` → pgvector → `unmapped_skills`         | Measurable tiers; unmapped queue grows the taxonomy                                            |
| Embeddings          | Local `all-MiniLM-L6-v2` via transformers.js (384 dims)        | Free, deterministic, no data leaves the machine                                                |
| PDFs                | Text extracted in memory; the file is never stored             | No object storage needed (free tier); privacy                                                  |
| Agent               | Hand-written tool loop, AI SDK only as provider layer          | Every line explainable; LangGraph in v2 for approvals                                          |
| Tests               | Vitest + Supertest                                             | Native ESM + TypeScript; Jest-compatible API                                                   |
| TypeScript          | 6.0.x                                                          | typescript-eslint and ts-jest do not support TS 7 yet                                          |

## Cost: $0, no credit card

| Piece        | Local                           | Hosted (later)                                     |
| ------------ | ------------------------------- | -------------------------------------------------- |
| Web          | `next dev`                      | Vercel Hobby                                       |
| API + worker | `ROLE=all`                      | Render free, fallback Hugging Face Spaces (Docker) |
| Postgres     | Docker `pgvector/pgvector:pg17` | Neon Free (1 GB, pgvector)                         |
| Redis        | Two Docker instances            | Upstash Free (one DB, TTL on every cache key)      |
| LLM          | Ollama                          | Gemini free tier, Groq free as backup              |
| Tracing      | —                               | Langfuse Cloud Hobby                               |

Rule: Gemini's free tier may use inputs for training, so only consented or synthetic resumes,
with personal data removed before any LLM call.

## Phases

| Phase               | Goal                                                                                   | Status                                        |
| ------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------- |
| 0 Foundation        | Monorepo, local infra, health, CI                                                      | **Done** (2026-12-04), deploy spikes deferred |
| 1 Data and taxonomy | ESCO + O\*NET + Wikidata + SO survey imported, embeddings, ~50 roles, transition edges | Next                                          |
| 2 Extraction        | Upload → queue → LLM → evidence check → taxonomy match; keyword baseline               |                                               |
| 3 Gap and path      | Gap query, recursive CTE paths, cache; Jaccard baseline; top-3 eval                    |                                               |
| 4 Agent             | Tool loop, plan validator, Langfuse; 3-way eval                                        |                                               |
| 5 Frontend          | Upload, profile, role (gap + path graph), plan chat                                    |                                               |
| 6 Hardening         | k6, integration tests, security pass                                                   |                                               |
| 7 Results           | README results table, resume bullets from measured numbers                             |                                               |

### Phase 0 notes

- Deploy spikes (Vercel/Render, SSE through the rewrite, Upstash command count) were deferred by
  choice; do them before Phase 2 relies on SSE.
- `npm audit` reports a moderate advisory in esbuild bundled by `drizzle-kit` (dev-only tool; the
  advisory concerns esbuild's dev server, which is not used). Not force-fixed.
- npm 12 blocks dependency install scripts by default (esbuild, msgpackr-extract). Everything works
  without them; msgpackr falls back to its pure-JS path.
