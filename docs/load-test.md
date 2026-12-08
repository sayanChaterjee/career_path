# Load test

Measured 2026-12-08 with k6 0.54 against the production build of the API (`node dist/main.js`,
`NODE_ENV=production`, one process, `ROLE=all`, so the API and the worker share it).

## Setup

| Piece       | Value                                                                       |
| ----------- | --------------------------------------------------------------------------- |
| Machine     | Laptop, Intel i3-1115G4 (2 cores, 4 threads), 8 GB RAM                      |
| Postgres    | Local Docker, full taxonomy (19,339 skills, 46 roles)                       |
| Redis       | Local Docker, queue and cache instances                                     |
| k6          | Docker, on the same machine (it competes with the API for CPU)              |
| Extraction  | `EXTRACTION_MODE=keyword` (no LLM, so no paid or rate-limited calls)        |
| Plans       | `PLAN_MODE=baseline` (the deterministic planner)                            |
| Queue limit | `EXTRACTION_RATE_PER_MINUTE=600` (production keeps 5 for the LLM free tier) |
| Rate limits | Unchanged: 10 uploads and 6 plans per user an hour                          |
| Users       | 80 signed-in test users with real sessions, removed afterwards              |

Requests go to the API directly with the internal key and a session cookie, so the numbers are the
API's own; the Vercel proxy and the network are not included.

## Mixed load

`load/k6.js`: 50 users browsing (profile, current role, next moves, fit, gap, paths, plans and
roles, with 0.25–0.75 s between requests) for 2 minutes; from 30 s to 90 s, 2 uploads a second
(each followed until extracted) and 1 plan a second (each followed until built), from other users.

| Measure                                  | Result               |
| ---------------------------------------- | -------------------- |
| Requests                                 | 11,594 (86 a second) |
| Failed requests                          | 0                    |
| Reads, median / p95                      | 7.5 ms / 19.8 ms     |
| Writes (upload, plan), median / p95      | 12.2 ms / 36.5 ms    |
| Upload to extracted, median / p95        | 276 ms / 296 ms      |
| Plan request to plan built, median / p95 | 268 ms / 281 ms      |
| Jobs not finished                        | 0 of 180             |

The upload-to-result and plan times include polling every 250 ms, so the real time is lower; they
show the queue keeps up at this rate.

## Read stress

`load/stress.js`: a fixed arrival rate of reads for 40 s each (resume, fit, gap, paths, next moves
for 50 users), raised step by step.

| Target rate | Before: served, p95 | After: served, p95 |
| ----------- | ------------------- | ------------------ |
| 200/s       | 201/s, 12.8 ms      | 200/s, 7.5 ms      |
| 400/s       | 400/s, 789 ms       | 400/s, 24.8 ms     |
| 600/s       | not run             | 599/s, 474 ms      |
| 800/s       | 392/s, 4,678 ms     | 666/s, 2,383 ms    |

No request failed at any rate; past the limit, requests queue and k6 drops new iterations.

### What limited it

At 400 requests a second the Node main thread was at 99 % CPU and Postgres at 40 %, so the API
was CPU bound, not waiting on the database. A CPU profile (`node --cpu-prof`) showed 21 % of all
samples in one function, `assess`: fit, next moves and paths computed the full gap for all 46
roles on every request, building evidence lists and sorting labels with `localeCompare`, only to
read one number from each.

The fix (`summarizeGap`) scores a role without evidence: one pass over the essential
requirements, `some()` over the options, and a set of the user's skill groups built once per
request. A unit test checks that it gives exactly the same readiness, fit and missing count as the
full gap for several profiles. The single-role gap page still builds the full gap.

Result: p95 at 400/s went from 789 ms to 25 ms, and the most served from about 392 to 666 a second
(+70 %).

## Limits of these numbers

- One laptop, with k6 on the same CPU; a separate load machine would show more headroom.
- Production runs on Render's free tier (0.1 CPU, 512 MB), which is far smaller than this laptop,
  and sleeps after 15 idle minutes. These numbers describe the code, not the deployment.
- With the LLM on, extraction and plans are bound by the provider's rate limits (Groq free tier:
  8,000 tokens a minute), not by this service; the queue limiter exists for that reason.

## Run it

```bash
npm run -w apps/api build
npm run -w apps/api load:sessions -- seed 80
cd apps/api && NODE_ENV=production LOG_LEVEL=warn EXTRACTION_MODE=keyword PLAN_MODE=baseline \
  LLM_PROVIDERS= EXTRACTION_RATE_PER_MINUTE=600 node --env-file=../../.env dist/main.js
docker run --rm --network host -v "$PWD/load:/load" -w /load -e INTERNAL_API_KEY=... \
  grafana/k6:0.54.0 run k6.js
docker run ... -e RATE=400 grafana/k6:0.54.0 run stress.js
npm run -w apps/api load:sessions -- clean
```

The session script refuses to run against a Neon URL; test users and their resumes are removed by
`clean`.
