# CareerPath design notes

Decisions made so far, and why.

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

| Phase               | Goal                                                                              | Status                                              |
| ------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------- |
| 0 Foundation        | Monorepo, local infra, health, CI                                                 | **Done** (2026-12-04), deploy spikes deferred       |
| 1 Data and taxonomy | ESCO + O\*NET + Wikidata + SO survey imported, embeddings, 46 roles, career moves | **Done** (2026-12-04), role and move review pending |
| 2 Extraction        | Upload → queue → LLM → evidence check → taxonomy match; keyword baseline          | Next                                                |
| 3 Gap and path      | Gap query, recursive CTE paths, cache; Jaccard baseline; top-3 eval               |                                                     |
| 4 Agent             | Tool loop, plan validator, Langfuse; 3-way eval                                   |                                                     |
| 5 Frontend          | Upload, profile, role (gap + path graph), plan chat                               |                                                     |
| 6 Hardening         | k6, integration tests, security pass                                              |                                                     |
| 7 Results           | README results table, resume bullets from measured numbers                        |                                                     |

### Phase 0 notes

- Deploy spikes (Vercel/Render, SSE through the rewrite, Upstash command count) were deferred by
  choice; do them before Phase 2 relies on SSE.
- `npm audit` reports a moderate advisory in esbuild bundled by `drizzle-kit` (dev-only tool; the
  advisory concerns esbuild's dev server, which is not used). Not force-fixed.
- npm 12 blocks dependency install scripts by default (esbuild, msgpackr-extract). Everything works
  without them; msgpackr falls back to its pure-JS path.

## Taxonomy

### What ESCO alone gets wrong (measured 2026-12-04)

- ESCO v1.2.1 has 13,960 skills and 96 IT occupations, but no React, Node.js, Docker, Kubernetes,
  AWS, Redis, Kafka, Terraform, GraphQL, REST, Linux or CI/CD.
- Its "software developer" essentials include "technical drawings" and "perform scientific
  research", and no concrete language or tool.
- It lists "TensorFlow" as an alternative label of "computer vision".

### Sources and what each contributes

| Source                                     | Contributes                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| ESCO                                       | Base skills, alternative labels, occupation-to-skill links (essential/optional)     |
| Wikidata (items with a Stack Overflow tag) | ~3,250 concrete technologies and their aliases                                      |
| O\*NET 31.0 Software Skills                | "Hot Technology" tools per occupation                                               |
| Stack Overflow survey 2026                 | Share of respondents in each role who use each technology                           |
| Seed files (`packages/data/src/seed`)      | Role catalog, seniority levels, extra/excluded skills, manual aliases, manual moves |
| ESCO-O\*NET crosswalk                      | Only used to check the role mappings                                                |

### Matching rules

- A Wikidata technology merges into an ESCO skill when their base labels match and the ESCO skill
  is in ESCO's digital collection (70 merges, e.g. PostgreSQL, SQL, Python).
- Alias confidence: label 1.0 and manual 1.0 > Wikidata 0.9–0.95 > ESCO alternative 0.8 > O\*NET
  or survey 0.75–0.85 > ESCO hidden 0.6. Ties break by source priority. This is what makes
  "tensorflow" resolve to the TensorFlow technology, not to "computer vision".
- Survey answers and O\*NET tools that match nothing become new technology skills, with every
  simpler form of the name as an alias ("Amazon Web Services (AWS)" → "AWS").

### Role skill importance

Each source gives a weight; weights combine with noisy-OR, `1 − Π(1 − w)`, so independent sources
reinforce each other without exceeding 1. A skill is essential at 0.5 or above.

| Evidence                                      | Weight                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| ESCO essential, digital skill                 | 0.55                                                                    |
| ESCO essential, other skill                   | 0.40                                                                    |
| ESCO optional                                 | 0.20 digital, 0.10 other                                                |
| Role has no usable survey data                | ESCO weights + 0.10                                                     |
| O\*NET hot technology in a technical category | 0.30                                                                    |
| Survey                                        | share of the role's respondents using it (if ≥ 8% and ≥ 50 respondents) |
| Seed `extraSkills`                            | 0.70                                                                    |

Links below 0.15 are dropped. Office, communication, CRM and graphics tools are excluded from
O\*NET except where a role family needs them (graphics for design, project tools for management).
Each link stores its per-source evidence, so the UI can explain why a skill matters.

### Career moves

- Derived moves: O\*NET related occupations (0.5 / 0.35 / 0.2 by tier), roles sharing an O\*NET
  occupation (0.25), ESCO broader/narrower occupations (0.25).
- Derived moves never go into an entry-level role, and only go sideways or one seniority level up.
- Each role keeps at most 6 derived moves; every manual move is kept.

### Import guarantees

- One transaction: readers see the old or the new taxonomy, never a mix.
- Skills and roles are upserted on a stable natural key (`source_key`, `slug`), so ids never
  change. Rows missing from the new data are retired (`retired_at`), not deleted, so later tables
  that reference them stay valid. A retired row that comes back keeps its old id.
- Every run is recorded in `data_imports` with each source's version and SHA-256.
- Embeddings are recomputed only for skills whose label or model changed.
