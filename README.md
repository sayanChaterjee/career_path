# CareerPath

Turns a resume into a list of **evidenced** skills, compares it with a target role, and plans the
shortest realistic route there: a small, open, measured version of what skills-intelligence
platforms sell to IT services firms.

> Status: **Phase 0 (foundation) done.** Next: Phase 1, data and taxonomy. See
> [docs/DESIGN.md](docs/DESIGN.md) for the design and the phase plan.

## Stack

| Layer          | Choice                                                                    |
| -------------- | ------------------------------------------------------------------------- |
| Monorepo       | npm workspaces + Turborepo                                                |
| Web            | Next.js 16 (App Router, `src/`), Tailwind v4                              |
| API and worker | Node 22+, Express 5, BullMQ (`ROLE=api\|worker\|all`)                     |
| Contracts      | Zod schemas in `@careerpath/contracts`, shared by web and api             |
| Database       | PostgreSQL 17 + pgvector + pg_trgm, Drizzle ORM                           |
| Redis          | Two instances: queue (persistent, `noeviction`) and cache (`allkeys-lru`) |
| Tests          | Vitest + Supertest                                                        |

## Layout

```
apps/web            Next.js app; /api/* is proxied to the API (same origin, no CORS)
apps/api            Express API + BullMQ worker in one codebase
packages/contracts  Zod schemas and types shared by web and api
packages/db         Drizzle schema, migrations, database client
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

## API

| Method | Path           | Purpose                                                   |
| ------ | -------------- | --------------------------------------------------------- |
| GET    | `/health/live` | Liveness: the process is up (never touches dependencies)  |
| GET    | `/health`      | Readiness: Postgres and both Redis; `503` if any are down |

Every error response has the shape `{ "error": { "code", "message", "requestId" } }`, and every
response carries an `x-request-id` header.

## Data attribution

Taxonomy data (from Phase 1): ESCO (European Commission), O\*NET (U.S. Department of Labor,
CC BY 4.0), Wikidata (CC0), Stack Overflow Developer Survey (ODbL).
