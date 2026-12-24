# CareerPath

Turns a resume into a list of **evidenced** skills, compares it with a target role, and plans the
shortest realistic route there: a small, open, measured version of what skills-intelligence
platforms sell to IT services firms.

Live at <https://career-path-eight-eta.vercel.app> (open to any Google account, with daily caps on uploads, plans and
AI tokens per person). Design and phase plan: [docs/DESIGN.md](docs/DESIGN.md).

## Results

Every number comes from a script in this repo; the reports it writes are linked. Samples are small
(8 fictional resumes, 40 anonymised career histories), so read them as evidence for the design
choices, not as benchmarks: one resume moves a plan or extraction figure by 12.5 points, and one
held-out title moves a current-role figure by about 1 point. The reports give 95 % intervals, and
most differences between methods are inside them. The gold labels were written by the project
author and one reviewer (the author) has rated four plans (all "good"). The matching thresholds
were first set on the same 8 resumes; they are now chosen on the validation files of a public
benchmark and checked once on its test files (see below).

| Area                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Compared with                                                                                                                                                                                 | Report                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Skill extraction                 | Hybrid (LLM + keyword) F1 **93.3 %** on 8 author-labelled resumes (95 % interval 89–97 %; precision 92.3 %, recall 94.3 %), 0 % unsupported evidence quotes; 93.7 % with the current matching on the same LLM output; optimistic, thresholds tuned on the same resumes                                                                                                                                                                                  | Keyword only 90.8 %, LLM only 88.3 %; hybrid − keyword +2.4 points (interval +0.2 to +4.9)                                                                                                    | [extraction-eval](docs/extraction-eval.md) |
| Taxonomy                         | 19,261 skills, 113,364 aliases from ESCO, O\*NET, Wikidata and Stack Overflow; covers 93.3 % of gold skills                                                                                                                                                                                                                                                                                                                                             | ESCO alone misses common tools (measured in DESIGN)                                                                                                                                           | [taxonomy-review](docs/taxonomy-review.md) |
| Skill linking (public benchmark) | On the TECH set of Decorte et al. (ESCO-labelled job-posting sentences), keyword tagger + gte-small similarity reaches RP@10 **55.2 %** (51–60 %) per sentence; the deployed single-answer matcher answers 61 % of spans and is right for 60.7 % of those (before the trigram, embedding-model and duplicate fixes: 53 % answered, 51.5 % right; all chosen on the validation files; an LLM reranker was tried and lost), scored by exact taxonomy node | Published: Decorte et al. 39.1, e5-large-v2 similarity 58.7, GPT-4 rerank 68.9 (unit of evaluation not stated exactly, so approximate)                                                        | [linking-eval](docs/linking-eval.md)       |
| Current role                     | Right role first for **67.0 %** of held-out titles (top 3: 80.7 %); asks the user when unsure                                                                                                                                                                                                                                                                                                                                                           | Title only 67.0 % (top 3: 78.4 %), skills only 6.8 %                                                                                                                                          | [career-eval](docs/career-eval.md)         |
| Next role                        | Actual next move in the top 3 for **39.4 %** of 33 held-out moves (95 % interval 25–56 %), ranked by transition strength; the tuned readiness weight (0.5) changes no top-1 or top-3 result                                                                                                                                                                                                                                                             | Jaccard skill similarity 18.2 %, paired difference +21.2 points (interval +3.0 to +39.4); readiness alone 18.2 %. Of 178 edges that come only from O\*NET, 9 appear in the histories          | [career-eval](docs/career-eval.md)         |
| Next role, public moves          | On 117 held-out JobHop moves (public, Flemish jobseekers), the graph puts the actual next role in the top 3 for **11.6 %** (6–18 %): it lists moves worth aiming for, not a forecast, since most real moves are lateral or step down                                                                                                                                                                                                                    | Popularity 28.2 %, move counts from the JobHop train split 42.7 % (counts − graph +31.2 points, interval +21.4 to +40.6)                                                                      | [jobhop-eval](docs/jobhop-eval.md)         |
| Career paths                     | Real journey in the top 3 paths for 62.5 % of 16; path query p95 **5.2 ms** (recursive CTE, 2,070 role pairs)                                                                                                                                                                                                                                                                                                                                           | Re-ranking by the skill gap of intermediate roles: first step right 62.5 % vs 56.3 % (one journey; within noise)                                                                              | [career-eval](docs/career-eval.md)         |
| Learning plans                   | Tool-calling agent with a validator and repair loop: valid plans in **24/24** cases over three paced runs on gpt-oss-20b, against 20/24 for draft + repair and 0/8 for a one-shot prompt; it schedules no more essentials than draft + repair (agent − draft +6.4, +11.5, −8.2 points, every interval includes zero) at about 2.3 times the calls                                                                                                       | Rule-based baseline schedules 49–60 % of open essentials; both LLM modes beat it in every run. An earlier +23-point agent lead over draft + repair (one run on a spare model) did not hold up | [plan-eval](docs/plan-eval.md)             |
| API under load                   | **400 reads/s at 25 ms p95**, up to ~666/s, 0 failed requests; mixed load with uploads and plans, 0 failures                                                                                                                                                                                                                                                                                                                                            | 789 ms p95 at 400/s before the profiled fix (+70 % capacity)                                                                                                                                  | [load-test](docs/load-test.md)             |
| Tests and security               | 320 tests (225 API, 70 data pipeline, 7 contracts, 18 browser; integration tests on a real Postgres); every route checked for 401 and 404; no secrets in history (gitleaks in CI)                                                                                                                                                                                                                                                                       | 2 access-control and resource gaps found and fixed                                                                                                                                            | [DESIGN](docs/DESIGN.md#hardening-phase-6) |

## What changed after v1

Each change was decided by a rule written down before measuring, chosen on validation data, and
scored once on held-out data. Three of the seven ideas were rejected.

| Change                                        | Outcome                                                                                                                                                       | Report                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Public skill-linking benchmark (TechWolf)     | Replaced tuning on the 8 resumes; the deployed matcher went from 51.5 % to 60.7 % right (TECH) and 56.5 % to 61.1 % (HOUSE), recall 27.2 % to 37.1 % on TECH  | [linking-eval](docs/linking-eval.md)       |
| Trigram threshold 0.6 → 0.8                   | Fewer loose matches; best F0.5 on validation                                                                                                                  | [linking-eval](docs/linking-eval.md)       |
| Embeddings all-MiniLM-L6-v2 → gte-small       | Best of four 384-dimension models on every ranking score; vector threshold 0.82 → 0.92                                                                        | [linking-eval](docs/linking-eval.md)       |
| 74 reviewed duplicate skills merged into ESCO | "computer security" and "cyber security" are one skill; resume skills re-pointed on import, checked by `data:verify`                                          | [taxonomy-review](docs/taxonomy-review.md) |
| Career settings retuned on the tuning split   | Fit prior 8, title weight 0.5, confidence margin 0.02: top-1 current role 67.0 %, top 3 80.7 %                                                                | [career-eval](docs/career-eval.md)         |
| Plan eval repeated three times, paced         | Agent valid in 24/24, draft + repair 20/24; an earlier +23-point agent lead did not hold up                                                                   | [plan-eval](docs/plan-eval.md)             |
| Graph tested on public career moves (JobHop)  | Ranks below popularity on real moves, so the app now says "suggested" next moves, not "common" ones                                                           | [jobhop-eval](docs/jobhop-eval.md)         |
| LLM reranker for vector matches               | Rejected: gpt-oss-20b and -120b lost on validation; Gemini tied (59.65 vs 59.45 F0.5) with overload errors. Off, `RERANK_PROVIDER` picks the model if enabled | [linking-eval](docs/linking-eval.md)       |
| Move counts from JobHop                       | Rejected: only 0.9 % of JobHop jobs map to a role and 14 of 46 roles never appear                                                                             | [jobhop-eval](docs/jobhop-eval.md)         |
| JobBERT-v2 as the title encoder               | Rejected at the memory check: the faithful 4-bit build adds about 190 MB, too much for the 512 MB server                                                      | [DESIGN](docs/DESIGN.md#current-role)      |

## Stack

| Layer          | Choice                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Monorepo       | npm workspaces + Turborepo                                                                                        |
| Web            | Next.js 16 (App Router, `src/`), Tailwind v4, TanStack Query, Motion                                              |
| API and worker | Node 22+, Express 5, BullMQ (`ROLE=api\|worker\|all`)                                                             |
| Contracts      | Zod schemas in `@careerpath/contracts`, shared by web and api                                                     |
| Database       | PostgreSQL 17 + pgvector + pg_trgm, Drizzle ORM                                                                   |
| Redis          | Two instances locally (queue `noeviction`, cache `allkeys-lru`); one Upstash database in production, eviction off |
| Tests          | Vitest + Supertest                                                                                                |

## Layout

```
apps/web            Next.js app; /api/* is proxied to the API (same origin, no CORS)
apps/api            Express API + BullMQ worker in one codebase
packages/contracts  Zod schemas and types shared by web and api
packages/db         Drizzle schema, migrations, database client
packages/data       Taxonomy pipeline: download, import, embed, verify, report
infra/              Local infrastructure config (Postgres init)
data/raw/           Downloaded datasets (gitignored, re-created by scripts)
data/private/       Real resumes / anything with personal data (gitignored)
docs/               Design notes
```

## Run it locally

Requirements: Node 22+ (24 recommended, see `.nvmrc`), npm, Docker.

```bash
cp .env.example .env        # defaults match docker-compose.yml
npm install
npm run infra:up            # postgres :5433, redis-queue :6380, redis-cache :6381
npm run db:migrate
npm run dev                 # api :4000 (+ worker), web :3100
```

## Build the taxonomy

One manual step: download **ESCO v1.2.1, classification, English, CSV** from the
[ESCO portal](https://esco.ec.europa.eu/en/use-esco/download) and unzip it into `data/raw/esco/`.
Everything else is fetched by script and checksummed in `data/raw/manifest.json`.

```bash
npm run data:download       # O*NET 31.0, ESCO-O*NET crosswalk, SO survey 2026 (SHA-256 checked), Wikidata, SO tags
npm run data:import         # one transaction, ~30 s; re-running keeps skill ids stable
npm run data:embed          # local gte-small embeddings, a few minutes first time, incremental after
npm run data:verify         # data-quality checks; exits non-zero on failure
npm run data:report         # regenerates docs/taxonomy-review.md
```

| Result                                               | Count                   |
| ---------------------------------------------------- | ----------------------- |
| Skills (ESCO + Wikidata + SO tags + O\*NET + survey) | 19,261                  |
| Aliases used for matching                            | 113,364                 |
| Roles                                                | 46                      |
| Role-skill links                                     | 7,517 (1,543 essential) |
| Career moves                                         | 315                     |
| Job titles for roles (seed + ESCO)                   | 462                     |
| Substitution groups / skills in them                 | 22 / 114                |
| Skill hierarchy links (ESCO + implied)               | ~6,550                  |

How a role's skills are scored, and why, is in [docs/DESIGN.md](docs/DESIGN.md#taxonomy).

Stack Overflow tags come from the Stack Exchange API, which allows 300 requests a day without a
key. The download saves its progress after every batch; if it stops at the quota, run
`npm run data:download` again the next day and it continues where it stopped. Add
`-- --refresh-stackoverflow` to list the tags again (excerpts already fetched are kept).

## Resume extraction

Upload a resume (PDF, DOCX or pasted text). The worker reads it, removes emails, phone numbers and
links, asks an LLM for skills and jobs with a verbatim quote for each, drops anything whose quote
is not in the resume, and maps each skill onto the taxonomy (alias → trigram → embedding). Results
keep the quote, so every skill can be traced to a line.

An LLM is optional. Without one, a keyword matcher runs instead and the result is marked
`degraded`. Both free options need no credit card:

| Provider | Get a key                                              | `.env`                                   |
| -------- | ------------------------------------------------------ | ---------------------------------------- |
| Gemini   | [Google AI Studio](https://aistudio.google.com/apikey) | `GEMINI_API_KEY=...`                     |
| Groq     | [Groq console](https://console.groq.com/keys)          | `GROQ_API_KEY=...`                       |
| Ollama   | `docker compose --profile llm up -d ollama`            | `OLLAMA_BASE_URL=http://localhost:11434` |

`LLM_PROVIDERS` sets the order to try (default `groq,gemini`); a rate-limited or failing provider
falls through to the next. `EXTRACTION_MODE` is `hybrid` (LLM plus keywords, default), `llm` or
`keyword`.

`LLM_RERANK=true` (off by default) lets an LLM pick among the top vector candidates at or above
`RERANK_FLOOR` (0.85); `RERANK_PROVIDER` (default `gemini`) chooses the model. It did not beat
the plain threshold on the benchmark, and it falls back to the threshold when the model fails.

```bash
npm run eval:linking -- --validation                    # public benchmark, validation files
npm run eval:linking -- --validation --rerank --provider=gemini
npm run eval:linking -- --write                         # test files; writes docs/linking-eval.md
```

Groq's free tier allows about 8,000 tokens a minute and a resume takes about 1,300, so
`EXTRACTION_RATE_PER_MINUTE` defaults to 5. `GROQ_REASONING_EFFORT=low` (default) is needed
for `gpt-oss` models to return valid JSON.

Free LLM tiers may use what you send to improve their products. Only use resumes you have consent
for; personal contact details are removed before any call, but names and employers are not.

```bash
npm run eval:extraction                     # precision/recall on apps/api/eval/extraction
npm run eval:extraction -- --modes=keyword  # one mode
npm run eval:extraction -- --write          # also regenerate docs/extraction-eval.md
```

Private test resumes can go in `data/private/extraction-eval/` (same layout: `cases/*.txt` and
`gold.json`); they count in the totals but are never written to the report.

Open http://localhost:3100. The status panel shows each dependency's health, through the Next.js
proxy.

Useful commands:

```bash
npm test                              # all workspaces
npm run lint && npm run typecheck
npm run build                         # api -> apps/api/dist, web -> .next
npm run ping:queue -w @careerpath/api # enqueue a job and wait for the worker's answer
npm run infra:reset                   # wipe local data volumes
docker compose --profile llm up -d ollama   # optional local LLM
```

Container image for the API (and worker):

```bash
docker build -f apps/api/Dockerfile -t careerpath-api .
docker run --rm -p 4000:4000 --env-file .env -e ROLE=all careerpath-api
```

Note: inside a container, `localhost` is the container itself. Point `DATABASE_URL` and the
Redis URLs at reachable hosts (or use `--network host` on Linux).

## Skill gap and career paths

```bash
npm run eval:career -- --write   # needs data/private/career-histories.json; writes docs/career-eval.md
npm run eval:jobhop -- --write   # needs the JobHop v2 Parquet files in data/raw/jobhop; writes docs/jobhop-eval.md
```

The gap groups a role's alternatives ("a relational database: PostgreSQL, MySQL, ...") so one is
enough, counts a narrower skill towards a broader one (Spring Boot shows "web services"), and
gives partial credit for an unlisted skill from the same group. Paths come from a recursive SQL
query over the career moves (p50 under 3 ms). How it was measured is in
[docs/career-eval.md](docs/career-eval.md); the design is in [docs/DESIGN.md](docs/DESIGN.md#gap-and-paths).

## Learning plans

```bash
npm run eval:plans -- --write   # baseline vs one-shot vs agent on the eval resumes; writes docs/plan-eval.md
```

A plan request (`target`, optional `from`, `weeks`, `hoursPerWeek`) is queued and built by the
worker. In `agent` mode the model calls tools for the profile, the paths and each role's gap, then
submits a plan; a validator rejects skills that are not in the gap data or already known, open
essentials neither scheduled nor deferred, skills given too few hours (6 for a missing skill, 3
for a transferable one), links, and plans over the time budget, and the model gets up to two
repairs. If the last draft only leaves essentials out or short of hours, they are deferred and the
plan is accepted (counted in `usage.autoDeferred`). Otherwise, or if every model is down, the
deterministic baseline plan is served, marked `degraded`. Each profile also gets a seniority level from its job dates and
titles. Traces go to Langfuse when `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set.
Results are in [docs/plan-eval.md](docs/plan-eval.md).

## Web app

`apps/web` has these screens, all behind Google sign-in:

- **Sign in** (`/signin`): Continue with Google.
- **Home**: upload a file or paste text, and see your recent resumes.
- **Profile** (`/resumes/:id`): live progress while the resume is processed, then your current role
  (with a picker when the guess is unsure), seniority, skills with the resume line behind each,
  suggested next moves and best-fitting roles.
- **Role** (`/resumes/:id/roles/:slug`): the routes from your role as a graph, the skill gap, and the
  learning plan as a chat: the agent's steps stream in while it works, and each message you send
  produces a new checked version of the plan.
- **Account** (`/account`): sign out, or delete the account with every resume and plan.
- **Status** (`/status`): live health of the API, Postgres and both Redis instances.

The interface is a pure black theme with its own components and effects (`components/ui`,
`components/fx`). Data goes through TanStack Query with server-sent events driving cache
invalidation; see [docs/DESIGN.md](docs/DESIGN.md#frontend) for the data layer and design system.

Skill dots read strong (≥ 0.85), medium (≥ 0.6) or weak. They are display thresholds on the
extraction confidence, not calibrated probabilities.

## API

| Method | Path                                | Purpose                                                                                                                                                                             |
| ------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health/live`                      | Liveness: the process is up (never touches dependencies)                                                                                                                            |
| GET    | `/health`                           | Readiness: Postgres and both Redis; `503` if any are down                                                                                                                           |
| GET    | `/auth/google?next=`                | Start Google sign-in (PKCE, state and nonce in a 10-minute HttpOnly cookie)                                                                                                         |
| GET    | `/auth/google/callback`             | Google returns here; checks state, verifies the ID token and sets the session cookie                                                                                                |
| GET    | `/auth/me`                          | The signed-in user                                                                                                                                                                  |
| POST   | `/auth/logout`                      | End the session                                                                                                                                                                     |
| DELETE | `/auth/me`                          | Delete the account, its sessions, resumes and plans                                                                                                                                 |
| POST   | `/resumes`                          | Upload: multipart field `file` (PDF/DOCX/TXT, ≤ 2 MB) or JSON `{ "text" }`. `202` queued, `200` if already uploaded                                                                 |
| GET    | `/resumes`                          | Your recent resumes                                                                                                                                                                 |
| GET    | `/resumes/:id`                      | Status, skills with evidence, unmatched mentions, jobs                                                                                                                              |
| GET    | `/resumes/:id/events`               | Server-sent events: one `status` event per change, closes when done                                                                                                                 |
| DELETE | `/resumes/:id`                      | Delete the resume and everything extracted from it                                                                                                                                  |
| GET    | `/resumes/:id/current-role`         | The inferred current role, the top candidates, and whether the guess is confident enough to use without asking                                                                      |
| GET    | `/resumes/:id/fit`                  | Every role ranked by how well the resume fits it                                                                                                                                    |
| GET    | `/resumes/:id/gap?role=`            | The role's requirements, each met, transferable or missing, with the resume skills that show it                                                                                     |
| GET    | `/resumes/:id/next-roles?from=`     | Suggested next roles from the current role (inferred from the latest job title if `from` is left out)                                                                               |
| GET    | `/resumes/:id/paths?to=&from=`      | Top 3 paths to a target role, ranked with the skill gap of each step                                                                                                                |
| POST   | `/resumes/:id/plans`                | Queue a learning plan: `{ "target", "from"?, "weeks"?, "hoursPerWeek"? }`. `202` with links                                                                                         |
| GET    | `/resumes/:id/plans`                | The resume's recent plans                                                                                                                                                           |
| GET    | `/resumes/:id/plans/:planId`        | Status, current step, the plan, validator issues, usage, and whether the baseline was served                                                                                        |
| GET    | `/resumes/:id/plans/:planId/events` | Server-sent events: `status` and `step` changes, closes when done                                                                                                                   |
| POST   | `/resumes/:id/plans/:planId/revise` | Ask for a change: `{ "message", "weeks"?, "hoursPerWeek"? }`. A new plan version is queued with the earlier plan as context; "6 weeks" or "10 hours" in the message sets the budget |
| GET    | `/roles`                            | The 46 roles                                                                                                                                                                        |
| GET    | `/roles/:slug`                      | A role's grouped requirements, expected practices and next moves                                                                                                                    |
| GET    | `/paths?from=&to=`                  | Top 3 paths between two roles by transition strength                                                                                                                                |

Through the web app these are under `/api/...`. Everything except `/health/live` and the sign-in
routes needs a session and answers `401` without one; another user's resume or plan answers
`404`. Each user can hold 6 live streams open at once (`429` beyond that). Uploads are limited to 10 an
hour and plans to 6 an hour (`PLANS_PER_HOUR`), and resumes are deleted after 30 days.

Every error response has the shape `{ "error": { "code", "message", "requestId" } }`, and every
response carries an `x-request-id` header.

## Load and security

On a laptop (2-core i3), the API serves 400 reads a second at 25 ms p95 and up to about 666 a
second, with no failed requests; a CPU profile found the bottleneck and the fix raised that limit by
70 %. Mixed load with uploads and plans has 0 failures and every job finished. Method, numbers and
limits: [docs/load-test.md](docs/load-test.md). The security review and its findings are in
[docs/DESIGN.md](docs/DESIGN.md#hardening-phase-6).

## Handling abuse

The log warns when a user reaches their daily AI share or a model's budget passes 50 % and 80 %.
To act on it, with `DATABASE_URL` and `REDIS_CACHE_URL` pointing at production:

```bash
npm run users -- top                  # today's AI tokens per user
npm run users -- block <email|owner>  # ends their sessions and refuses sign-in
npm run users -- unblock <email|owner>
```

## Deploy

Everything runs on free tiers with no credit card. Put the database, Redis and the API in one
region (Singapore here).

| Piece               | Service | Setup                                                                              |
| ------------------- | ------- | ---------------------------------------------------------------------------------- |
| Web                 | Vercel  | Root directory `apps/web`                                                          |
| API and worker      | Render  | Docker, Dockerfile `apps/api/Dockerfile`, context `.`, health check `/health/live` |
| Postgres + pgvector | Neon    | Load from your machine (below)                                                     |
| Redis               | Upstash | One database for queue and cache, eviction off (BullMQ needs every key kept)       |

The browser only talks to Vercel. `apps/web/src/proxy.ts` forwards `/api/*` to the API with a
shared `INTERNAL_API_KEY` and the caller's IP; the API answers 404 to anything without the key
except `/health/live`, and refuses to start in production without one. Generate the key with
`openssl rand -hex 32` and set the same value on both services.

| Render variable                              | Value                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `DATABASE_URL`                               | Neon connection string                                                                |
| `REDIS_QUEUE_URL`, `REDIS_CACHE_URL`         | Upstash `rediss://` URL (same for both)                                               |
| `INTERNAL_API_KEY`                           | the shared key                                                                        |
| `WEB_ORIGIN`                                 | the Vercel URL                                                                        |
| `GROQ_API_KEY`                               | LLM for extraction and plans                                                          |
| `GOOGLE_GENERATIVE_AI_API_KEY`               | Gemini, the fallback when Groq is out                                                 |
| `LLM_PROVIDERS=groq,gemini`                  | order of providers (this is the default)                                              |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | optional: plan traces in Langfuse                                                     |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`   | Google OAuth client (below)                                                           |
| `AUTH_ALLOWED_EMAILS`                        | optional: comma-separated allowlist                                                   |
| `TURNSTILE_SECRET_KEY`                       | optional: Turnstile secret, pairs with the web site key                               |
| `USER_DAILY_TOKENS`, `SIGN_UPS_PER_DAY`      | optional: per-user LLM share, new accounts a day (defaults 40000, 100)                |
| `LLM_PRICES`                                 | optional: JSON of USD per million tokens, e.g. `{"model":{"input":0.1,"output":0.4}}` |

| Vercel variable      | Value                                                          |
| -------------------- | -------------------------------------------------------------- |
| `API_INTERNAL_URL`   | the Render URL                                                 |
| `INTERNAL_API_KEY`   | the same shared key                                            |
| `TURNSTILE_SITE_KEY` | optional: Cloudflare Turnstile site key (bot check on sign-in) |

Google sign-in: in Google Cloud Console create an OAuth client of type "Web application" with the
redirect URIs `<web origin>/api/auth/google/callback` (the Vercel URL, and
`http://localhost:3100` for local runs). Without the two Google variables the API still starts, but
nobody can sign in, so every data route answers `401`.

Load the taxonomy into Neon from a machine that has `data/raw` (it never goes through GitHub):

```bash
export DATABASE_URL='<neon connection string>'
npm run db:migrate && npm run data:import && npm run data:embed && npm run data:verify
```

The Render free tier sleeps after 15 idle minutes, so the first request after that is slow, and
the embedding model downloads again after each restart. The landing and sign-in pages wake the API
in the background, and signed-in pages show a "waking the server up" notice when a request takes
more than 4 seconds. Idle Redis traffic is kept low by the BullMQ defaults (`BULLMQ_DRAIN_DELAY_SECONDS`
30, `BULLMQ_STALLED_INTERVAL_MS` 300000) and by running maintenance on in-process timers. Those
timers also run a minute after every start, and the `Daily check` workflow
(`.github/workflows/daily.yml`) wakes the API once a day through the public readiness check, so
expired resumes are deleted even when nobody visits; the workflow fails, and GitHub emails the
owner, if the site does not come up.

`render.yaml` describes the Render service (secrets are entered in the dashboard, never in the
file). To measure real latency, run `npm run -w apps/api latency` with `DATABASE_URL` set to the
production database: it prints p50 and p95 for uploads and plans from the stored timestamps,
without any resume content.

## Data attribution

- ESCO v1.2.1 and the ESCO-O\*NET crosswalk, © European Union, reused with attribution.
- O\*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration,
  CC BY 4.0. Modified for this project.
- Wikidata, CC0 1.0.
- Stack Overflow tag names and tag wiki excerpts, CC BY-SA 4.0. Only names and aliases derived
  from them are stored in the database.
- Stack Overflow Developer Survey 2026, Open Database License (ODbL) 1.0. Only aggregated shares
  are stored.
- Embedding model: `Xenova/gte-small` (MIT).
- Skill-linking benchmark: TechWolf skill-extraction-tech and -house (Decorte et al. 2022),
  CC BY 4.0. Downloaded for evaluation only; not stored in the database.
- JobHop v2 (Johary, Bied, Mara and De Bie, RecSys in HR 2026), CC BY 4.0, data provided by VDAB.
  Used for evaluation only; only aggregate results are published.
