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
| Auth                | Google OAuth (code + PKCE) in the API; opaque DB sessions      | No password storage; sessions revocable at once; no JWT to leak or expire late                 |
| Worker deployment   | One codebase, `ROLE=api\|worker\|all`                          | Free hosting has no separate worker; split is a deploy choice                                  |
| Queue               | BullMQ on Redis, not RabbitMQ                                  | Need retries, backoff, rate limit, dedupe and job status; Redis is already there for the cache |
| Redis instances     | Queue: AOF, `noeviction`. Cache: `allkeys-lru`, no persistence | BullMQ must never lose keys to eviction; the cache must evict                                  |
| Source of truth     | Postgres `resumes.status`; Redis only delivers                 | Redis can lose ~1 s of writes; a sweeper re-queues resumes stuck for 15 min                    |
| Graph storage       | Recursive CTE in Postgres, not Neo4j                           | ~50 roles; one fewer system; benchmark vs precomputed all-pairs paths                          |
| Taxonomy matching   | exact alias → `pg_trgm` → pgvector → kept as unmatched         | Measurable tiers; unmatched mentions show what the taxonomy lacks                              |
| Embeddings          | Local `gte-small` via transformers.js (384 dims)               | Free, deterministic, no data leaves the machine                                                |
| Uploaded files      | Bytes in Postgres only until parsed; then only redacted text   | No object storage needed (free tier); no name or contact details at rest                       |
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

| Phase               | Goal                                                                              | Status                |
| ------------------- | --------------------------------------------------------------------------------- | --------------------- |
| 0 Foundation        | Monorepo, local infra, health, CI                                                 | **Done** (2026-12-04) |
| 1 Data and taxonomy | ESCO + O\*NET + Wikidata + SO survey imported, embeddings, 46 roles, career moves | **Done** (2026-12-04) |
| 2 Extraction        | Upload → queue → LLM → evidence check → taxonomy match; keyword baseline          | **Done** (2026-12-05) |
| 3 Gap and path      | Gap query, recursive CTE paths, cache; Jaccard baseline; top-3 eval               | **Done** (2026-12-06) |
| 4 Agent             | Tool loop, plan validator, Langfuse; 3-way eval; seniority level per profile      | **Done** (2026-12-07) |
| 5 Frontend          | Upload, profile, role (gap + path graph), plan chat                               | **Done** (2026-12-08) |
| 6 Hardening         | k6, integration tests, security pass                                              | **Done** (2026-12-08) |
| 7 Results           | README results table, resume bullets from measured numbers                        | **Done** (2026-12-09) |

### Phase 0 notes

- Deployed: web on Vercel, API and worker on Render, Postgres on Neon, Redis on Upstash. SSE
  streams through the Vercel rewrite (events arrived at 0.8 s and 4.5 s, not buffered). The Upstash
  command count has not been measured.
- Idle Redis traffic (2026-12-13). A BullMQ worker blocks for `drainDelay` only while its queue has
  no delayed job; with one it re-polls at least every 10 s. The hourly cleanup and 10-minute sweep
  were repeatable jobs on a `system` queue, so that worker always had a delayed job and polled
  Upstash every 10 s. They now run on in-process timers (once 30 s and 60 s after start, then every
  10 minutes and every hour), which also suits a host that sleeps after 15 idle minutes, and the
  `system` worker is gone; `ping` jobs go to the extraction queue. Defaults: `drainDelay` 30 s,
  stalled check every 5 minutes, QueueEvents blocking 30 s. Estimated idle load: about 2,900
  blocking reads a day for the worker and as many for QueueEvents, plus about 300 stalled checks
  (an estimate, not a measurement; read the Upstash dashboard after a day).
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
| Stack Overflow tags (≥ 500 questions)      | ~1,750 technologies Wikidata misses (Grafana, Redux, Mockito, dbt), plus aliases    |
| O\*NET 31.0 Software Skills                | "Hot Technology" tools per occupation                                               |
| Stack Overflow survey 2026                 | Share of respondents in each role who use each technology                           |
| Seed files (`packages/data/src/seed`)      | Role catalog, seniority levels, extra/excluded skills, manual aliases, manual moves |
| ESCO-O\*NET crosswalk                      | Only used to check the role mappings                                                |

### Matching rules

- Wikidata's Stack Overflow link also covers plain concepts ("payment", "bank", "map"). An item
  whose label is a plain English word (lowercase at least 3 times in ESCO skill descriptions) is
  skipped unless Wikidata types it as technology: an instance or subclass of software, hardware,
  programming language, protocol, file format, data structure, algorithm and similar, or studied
  by computer science, IT, machine learning or security (`typed_items.csv`). This keeps `make`
  and `fish` and drops 86 items; wider type filters dropped real concepts such as "regular
  expression" and "eventual consistency", because Wikidata types them inconsistently.
- A Wikidata technology merges into an ESCO skill when their base labels match and the ESCO skill
  is in ESCO's digital collection (70 merges, e.g. PostgreSQL, SQL, Python).
- Duplicates the automatic rule misses are merged from a reviewed list
  (`packages/data/src/seed/merges.ts`, 74 pairs such as Wikidata "computer security" into ESCO
  "cyber security", "Xcode 12" into "Xcode"). Candidates came from equal labels after spelling
  normalisation and from embedding similarity of at least 0.85; each was checked by hand, and
  lookalikes stay apart ("Graphite" the monitoring tool, "Flux" the React pattern, "orchestration").
  20 of them are nouns that ESCO phrases as activities, where knowing one means doing the other
  ("object-oriented programming" into "use object-oriented programming", "regular expression"
  into "utilise regular expressions"); pairs where the activity asks for more stay apart ("user
  interface" and "design user interface", "computer network" and "design computer network"). The ESCO skill keeps its id and gains the
  duplicate's aliases and identifiers; the duplicate is retired, stored resume skills are
  re-pointed during the import, and `data:verify` fails if a merged duplicate comes back. A merge
  is skipped, and counted, if the duplicate's label changes upstream.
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

Package managers and installers from the survey (npm, pip, Homebrew, Yarn and others) are never
linked: they come with a language or an operating system and nobody learns them as a skill. Seed
roles add concrete core skills (`extraSkills`: Solidity for blockchain, Kali Linux and Metasploit
for penetration testers) and drop whole substitution groups that survey respondents happen to use
but the role does not need (`excludeGroups`: no programming language for product or project
managers). `data:verify` fails if any role has fewer than 4 scored essentials; before the curation
network architect, QA manager and CISO had none.

Links below 0.15 are dropped. Office, communication, CRM and graphics tools are excluded from
O\*NET except where a role family needs them (graphics for design, project tools for management).
Each link stores its per-source evidence, so the UI can explain why a skill matters.

### Career moves

- Derived moves: O\*NET related occupations (0.5 / 0.35 / 0.2 by tier), roles sharing an O\*NET
  occupation (0.25), ESCO broader/narrower occupations (0.25).
- Derived moves never go into an entry-level role, and only go sideways or one seniority level up.
- A move backed only by O\*NET related occupations is kept at full strength only when the two
  roles share at least 20 % of their essential skills (Jaccard; 10 % within one family);
  otherwise it keeps a quarter of its strength, as a fallback. O\*NET maps several of the 46 roles
  to one occupation, which produced moves like Data Analyst → Blockchain Developer. The cut-off is
  about the lower quartile of overlap among manual moves (median 0.29), not tuned on the
  histories.
- Each role keeps at most 6 derived moves; every manual move is kept.

### Import guarantees

- One transaction: readers see the old or the new taxonomy, never a mix.
- Skills and roles are upserted on a stable natural key (`source_key`, `slug`), so ids never
  change. Rows missing from the new data are retired (`retired_at`), not deleted, so later tables
  that reference them stay valid. A retired row that comes back keeps its old id.
- Every run is recorded in `data_imports` with each source's version and SHA-256.
- Embeddings are recomputed only for skills whose label or model changed.

## Extraction

### Pipeline

```
POST /resumes ─▶ resumes row (bytes, status=queued) ─▶ BullMQ "extraction" (jobId = resume id)
worker: parse (unpdf / mammoth / UTF-8) ─▶ clean ─▶ redact name, email, phone, links ─▶ store text, drop bytes
      ─▶ LLM (structured output, providers in order) ─▶ evidence check ─▶ match ─▶ one transaction
API:  GET /resumes/:id/events ◀─ QueueEvents (one per API process) + 5 s DB poll as a safety net
```

- The file type is read from its bytes, not its name. Legacy `.doc`, other zips and binaries are
  refused with `415`. Scanned PDFs have no text and fail with `no_text` and a message saying why.
- The resume is sent as delimited, untrusted data; the system prompt says never to follow
  instructions inside it. The model can still be fooled into listing a skill written in the
  resume, but it cannot invent one: every skill needs a quote that is found in the text.
- Evidence check: quote and resume are both folded (lowercase, punctuation to spaces) and the quote
  must appear on word boundaries. `...` splits a quote into parts that must appear in order within
  400 characters. Quotes that fail are dropped and counted (`droppedNoEvidence`).
- A skill is `explicit` when its name appears in the quote; inferred ones (e.g. "REST" from "built
  RESTful services") keep a lower confidence.

### Matching

| Tier    | How                                                                                                              | Guard                                                           |
| ------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| alias   | whole-name variants (`X (Y)`, `X framework`, `X APIs`) against `skill_aliases`                                   | no splitting into words or acronyms ("Argo CD" ≠ "CD")          |
| trigram | `pg_trgm` similarity ≥ 0.8 on aliases (GIN index); was 0.6, raised after the public benchmark (see linking-eval) | not if one name contains the other ("Grafana" ≠ "Grafana Loki") |
| vector  | gte-small embedding, nearest skill by cosine (HNSW), ≥ 0.92; only embeddings from the same model are searched    | only for what the first two tiers missed                        |

An optional LLM step (`LLM_RERANK`, off) lets the model pick among the top five vector candidates
or reject them all. It lost on the benchmark's validation files with both gpt-oss models (mean
F0.5 at most 58.9 against 59.5 without it): the models rarely reject, so it trades precision for
recall. gemini-3.5-flash-lite edged past (59.65 against 59.45, and resume F1 94.4 % to 95.5 %), but
within noise and with overload errors during the run, so it stays off. `RERANK_PROVIDER` (default
gemini) picks which configured provider reranks, separate from the extraction models. It falls back
to the vector threshold when every model fails or is out of budget.

Results are cached in Redis per graph version (`skillmatch:v{n}:{mention}`), so a taxonomy import
invalidates them without a flush.

### Failure handling

| Failure                        | What happens                                                      |
| ------------------------------ | ----------------------------------------------------------------- |
| Provider rate-limited or 5xx   | Next provider in `LLM_PROVIDERS`                                  |
| Every provider down            | Job retried (3 attempts, exponential backoff from 10 s)           |
| Still down on the last attempt | Keyword extraction, result marked `degraded` instead of failing   |
| No LLM configured              | Keyword extraction, `degraded`                                    |
| Unreadable or empty file       | Failed at once, no retries, reason shown; re-uploading retries it |
| Redis lost the job             | Sweeper re-queues resumes not updated for 15 min (job id dedupes) |
| Queue down at upload           | `503`, resume marked failed so it is not left queued              |

### Evaluation

8 fictional resumes in `apps/api/eval/extraction`, one per role family, with hand-made gold
labels pinned to exact taxonomy labels (an `A|B` entry accepts duplicates such as "CSS" and
"Cascading Style Sheets"; a `!` entry is a skill the taxonomy does not have). Results are in
[extraction-eval.md](extraction-eval.md).

| Mode    | Precision | Recall | F1     | p50   |
| ------- | --------- | ------ | ------ | ----- |
| keyword | 93.2 %    | 88.6 % | 90.8 % | 2 ms  |
| llm     | 97.4 %    | 80.7 % | 88.3 % | 1.2 s |
| hybrid  | 92.3 %    | 94.3 % | 93.3 % | 1.6 s |

Run on 2026-12-21, after the keyword rules for names, titles and plain words. These resumes are
also where the thresholds and rules were tuned, so the figures are optimistic.

LLM: Groq `openai/gpt-oss-20b`, about 1,300 tokens a resume. The LLM alone is the most precise but
skips skills it judges minor; keywords catch those, so hybrid (the default) has the best recall and
F1. Hybrid's extra false positives come from keywords ("SDK", "UI", "Computer Science").

Many taxonomy entries are plain English words ("requests" for the Python library, "payment",
"office", "server"). Words used in lowercase at least 3 times across ESCO's skill descriptions
count as plain words: an alias that is only lowercase is dropped, any other must match its exact
case, and a capitalised one that opens a sentence followed by a lowercase word ("Monitor services")
is skipped while list items ("React, Kafka") still count. The list comes from the descriptions,
not from the evaluation set; it lifted keyword precision from 85.9 % to 91.0 % and hybrid from
84.8 % to 89.5 % with no loss of recall.

A real resume (2026-12-21) showed more keyword mistakes the samples did not: "Browser Editor" read as
the Atom editor, "In Progress" as a programming language, "Open Source" as a game engine, "AI" as
Adobe Illustrator, and "latency", "cache", "queue" and "bug-fix" as skills. The matcher now skips a
capitalised plain word next to another capitalised word (part of a name), counts everyday words and
title-case concepts ("Business Analytics" in a conference name) only in a skills list, and needs
the exact case for a product's short name ("API Gateway"). A "Skills:" or "Tools:" line counts as a
skills list wherever it is. On the 8 samples, same database, keyword precision went from 91.2 % to
93.2 % with recall unchanged at 88.6 %. Sections now come from the resume's own headings, so
"Technical Skills" and "Achievements" are no longer filed under "other". The profile marks a skill
on every shown line that names it exactly, not only on its proof line.

`gpt-oss-20b` at its default reasoning effort returned empty or off-schema JSON (Groq 400
`json_validate_failed`) on every resume; `GROQ_REASONING_EFFORT=low` fixed it. Groq's validation
still fails now and then, so a schema failure is retried once on the same provider and counts as
transient, and `section` is a free string normalised in code instead of an enum.

The first run showed the taxonomy had only 80.8 % of the gold skills: Grafana, Redux, Mockito,
GitHub Actions, dbt, Databricks and JMeter exist in Wikidata but have no Stack Overflow tag there,
so the Wikidata query missed them. Adding Stack Overflow tags raised coverage to 90.7 % and
end-to-end recall from 72.2 % to 81.3 %, without touching the extractor. Fetching every tag's
excerpt (2026-12-08) added Argo CD among others: coverage 92.7 %, hybrid end-to-end recall 87.3 %.

### Stack Overflow tags

- Listing: `sort=popular` with a shrinking `max` count, one page per call. Paging 25 deep lost
  ~85 tags, because tags with equal counts come back in a different order on each page.
- Each tag's wiki excerpt gives the spelling ("MLflow", "Apache JMeter", "GitHub Actions") and
  expansions in parentheses ("dbt (data build tool)"). A short acronym with an expansion takes the
  expansion as its label ("Dynamic Host Configuration Protocol", alias "DHCP").
- Concepts are skipped: a name after "a/an/the", or defined with "refers to" / "the term". A plain
  word must be defined as "X is ..." with a kind of software in the first sentence; names with
  inner capitals, digits or symbols need only the latter.
- A tag merges into an existing skill only by its label or full tag name, only through a label,
  manual, Wikidata or Stack Overflow alias (never an ESCO alternative label), and only into a
  technology or digital skill. Otherwise it becomes a new technology. This stopped
  "huggingface-transformers" landing on ESCO's "electrical machines" and LabVIEW on "computer
  programming".
- Known upstream error: Wikidata gives the `retrofit` tag to "retrofitting". Fixed (2026-12-13)
  with manual aliases in `packages/data/src/seed/aliases.ts` ("Retrofit", "Retrofit 2" →
  Retrofit2): manual aliases have confidence 1.0, above Wikidata's 0.9, and the matcher takes the
  highest. That file is the place for further upstream mis-mappings; each one needs a re-import
  (`npm run data:import`) to reach a database. The cost is that a construction resume saying
  "retrofit" now gets the Android library; this app is for software roles.

## Why skills alone barely identify a role (investigated 2026-12-13)

The career eval names the right role from skills alone for 9.1 % of held-out titles (title only:
63.6 %). Three checks:

- Roles are not too alike. Essential-skill Jaccard between the 46 roles averages 0.089 over 1,035
  pairs (p90 0.193). A few neighbours are near-duplicates: ML engineer and AI application developer
  0.74, DevOps and platform engineer 0.70, frontend and full-stack developer 0.70. These cost top-1
  but not top-3.
- The histories are too sparse to test it. They come from public career stories: a role entry
  names a median of 2 skills, 51 of 192 entries name none, and a person has a median of 4 skills by
  the time of a move, against about 33 essentials per role. On the 8 extraction-eval resumes (16 to
  20 gold skills each, with known roles) skills alone put the right role first for 3 of 8 and in the
  top 3 for 5 of 8. The 9.1 % mostly measures the test data, not the method.
- Role requirements lean on ESCO's abstract wording and on generic tools. Test automation engineer
  has 20 essentials, such as "apply ICT systems theory", "manage system testing", Docker, PostgreSQL
  and AWS. A QA resume's Playwright, pytest, TestNG, Postman, REST Assured, JMeter and Jenkins are
  not requirements at all, so that resume ranked the role 13th, behind IT project manager. Backend
  (7th) and DevOps (8th) resumes lose to neighbouring or more senior roles in the same way.

Next steps, not done: a hand-checked list of concrete tools per role (the `extraSkills` field in
`seed/roles.ts` already allows it), and career histories from real resumes rather than short
stories, so skills-only matching can be measured fairly. The app is not affected as much as the eval suggests, because it
uses the title when there is one and asks when it is unsure.

## Gap and paths

### Why a plain set difference is wrong

Backend developer lists Python, JavaScript, C#, C++ and PHP as essential, because each is common
among backend developers, not because one person needs all five. It also lists ESCO abilities
such as "debug software" that no resume states. A set difference told a Java developer to learn
four languages.

### The gap

- **Substitution groups** (22, hand-curated in `packages/data/src/seed/groups.ts`): a role's
  skills from one group become one "any of" requirement. An unlisted skill from the same group
  (Gradle for Maven, Go for the language slot) is `transferable` and earns partial credit (0.5).
  Embeddings could not find these groups: JavaScript and Python have cosine 0.27.
- **Hierarchy**: ESCO's skill-to-skill links plus links a group implies (every relational
  database implies SQL, every backend framework "web services"). A resume skill satisfies its
  ancestors up to 4 levels.
- **Practices**: ESCO-only abilities (kind `skill`, no other source) are listed as expected
  practices, not scored; they are about 40 % of essentials and no resume states them. ESCO-only
  topics with no concrete identity (no Wikidata item or Stack Overflow tag: "computer
  engineering", "integrated development environment software", "digital systems") are listed the
  same way. They still count when guessing the current role, where they help tell roles apart
  (65.9 % top-1 with them, 55.7 % without), but a user is never told to learn them.
- **Readiness** = earned essential importance / total essential importance.
- **Fit across roles** = earned / (total + 8). Without the prior, roles with few requirements
  win on little evidence (business analyst ranked above backend developer for a Java resume).

### Current role

Each role has job titles: the seed's (`packages/data/src/seed/titles.ts`, written from common job
titles, not from the evaluation data) and the titles of ESCO occupations that map to only that
role. The latest job title on the resume is embedded and compared with them; the score is title
similarity + 0.5 × fit. A senior title never maps to a role titled junior, a junior title never to
architect or manager level. Generic titles ("Senior Software Engineer") stay ambiguous, so the
API returns `basis` (`given`, `title` or `skills`) and `confident`, and takes `from` to override
the guess. A guess is confident when the top role leads the runner-up by at least 0.02; the margin
was chosen on the tuning split as the smallest giving 80% top-1 accuracy (held out: 67% of guesses
confident, 86% of those right). A guess from skills alone is never confident. Otherwise
`/resumes/:id/current-role` lists the top five candidates and the agent and UI ask the user to
pick. The right role is among them for only 69% of held-out unsure cases, so the picker must also
offer every role.

JobBERT-v2 (TechWolf, MIT, trained on job titles) was checked as the title encoder on 2026-12-24
and not adopted, because it does not fit the 512 MB server. The only build that runs in
transformers.js and stays close to the reference model is 4-bit (`onnx-community/JobBERT-v2-ONNX`,
`q4`, plus the model's 768→1024 title layer applied by hand: cosine 0.985 to the Python reference
on 16 titles, against 0.78 for the int8 build). Loaded beside gte-small it adds about 190 MB:
plain Node peaks at 392 MB for the two models alone, and the idle API process already uses 225 MB
before any model loads. Its accuracy was not measured, since the memory check came first.

### Paths

A recursive CTE walks `role_transitions` up to 4 moves without revisiting a role, ordered by
Σ −ln(strength), and returns 12 candidates (p50 2.8 ms over all 2,070 role pairs, so precomputing
all pairs is not needed). With a resume, candidates are re-ranked by cost + 0.25 × Σ (1 −
readiness) over intermediate roles. Raw candidates and each resume's skill profile are cached in
Redis under the graph version.

### Evaluation (docs/career-eval.md)

40 anonymised career histories, split by a hash of the id into tuning and held-out test; every
weight was chosen on the tuning split.

- Current role: title + fit 67.0 % top-1, 80.7 % top-3; title only 67.0 % / 78.4 %; skills only
  6.8 % / 23.9 %.
- Next role: the transition graph puts the actual move in the top 3 39.4 % of the time against
  18.2 % for skill Jaccard. Re-ranking by readiness barely matters: the tuning split picks a weight
  of 0.5 by a 0.002 MRR margin, and it changes no top-1 or top-3 result, so next roles are in
  effect ranked by the graph and readiness is shown beside each.
- Public moves (JobHop v2, [jobhop-eval](jobhop-eval.md)): on 117 held-out moves between roles
  that JobHop's ESCO codes map to unambiguously, the graph's top 3 holds the actual move 11.6 % of
  the time, below popularity (28.2 %) and move counts from JobHop's train split (42.7 %). Most of
  those moves are lateral or step down, which the graph omits on purpose, so the UI calls its
  output suggested moves, not common ones. Counts were not shipped: they cover 32 of 46 roles and
  come from one country's jobseekers.
- Paths: 94.4 % of journeys reachable within 4 moves (88.9 % before the O\*NET filter and the
  Backend moves to ML engineer, engineering manager, product manager and solutions engineer;
  next-role accuracy was unchanged); re-ranking by the skill gap of intermediate roles gets the first step right 62.5 %
  of the time against 56.3 % for the graph alone (one journey of 16, so within noise).
- Weak points: histories mention 2-5 skills per role, so skill signals are thin; 25 of 63
  observed moves are not a direct transition in the graph (curated moves come from general knowledge, never from these
  histories, so the test stays fair); numbers move by a case or two between runs of the tuning.

## Learning plans

### Flow

`POST /resumes/:id/plans` checks the resume and roles, stores a `queued` plan and adds a `plan` job
to the extraction queue (jobId = plan id), so no second worker polls Upstash. The worker
builds a context (profile, seniority, current role, paths, moves, cached gaps) and runs the
planner; progress steps go to the row and out over SSE.

### Planner

- Agent: a hand-written loop over `generateText` with `toolChoice: "required"` and tools without
  `execute` (`get_profile`, `get_paths`, `get_gap`, `submit_plan`), at most 8 steps. `get_gap` only
  answers for the start role and roles on the paths, so the model cannot wander the graph.
- Validator: every scheduled skill must come from the gap data and not be known already; every open
  essential of the target is scheduled or deferred with a reason; the path is a chain of real moves
  (or a direct jump when no route exists); week numbers, week count and hours (10 % slack) fit the
  budget; no links. A week's hours are split evenly among its skills, and each skill needs at
  least 6 hours in the plan if missing, 3 if transferable, or must be deferred. Labels in the
  stored plan come from the database, not the model.
- Repairs: rejected drafts go back with the issues, up to 2 times. A tool call the provider
  rejects (Groq `tool_use_failed`) is retried with a correction and counted as a repair.
- Rate limits: a 429 waits for the time the provider names (up to 30 s, 3 times). Both checks
  unwrap the AI SDK's `RetryError`, which is what reaches the caller after the SDK's own retry.
- Auto-defer: if the agent's last draft fails only because essentials are left out or have too
  few hours, those skills are taken out of the weeks and deferred ("not covered by this plan"),
  and the plan is accepted. The count is kept in `usage.autoDeferred` and the original issues in
  `issues`, so the failure stays visible. Grounding errors (unknown or already known skills, bad
  paths) are never salvaged.
- Fallback: if the model fails or runs out of repairs, the deterministic baseline is served with
  `degraded: true`. Baseline: open essentials by importance (16 h missing, 8 h transferable),
  then important optional skills, packed into weeks; what does not fit is deferred.
- One-shot (eval only by default): the same data in one prompt with a JSON schema, no repair.
- Tracing: Langfuse ingestion API, optional, batched and fail-open.
- Cost: `modules/llm/cost.ts` holds list prices in USD per million tokens (checked 2026-12-13:
  Gemini 3.5 Flash-Lite 0.30 / 2.50 from Google's pricing page; Groq gpt-oss-20b 0.17 / 0.36 and
  gpt-oss-120b 0.33 / 0.71 from third-party pricing guides, because Groq's page did not show its
  prices to a script; confirm them in the Groq console). `LLM_PRICES` overrides or extends the
  table; unpriced models (Ollama) count as free. Each plan stores `usage.costUsd`, including the
  tokens of models that failed before the one that answered; each extraction stores the cost of its
  LLM call; Langfuse generations carry input, output and total cost; both evals report cost per
  1,000 runs. On the free tiers the real bill is zero: the figure is what the same traffic would
  cost at list prices.

### Revisions

`POST /resumes/:id/plans/:planId/revise` takes a message ("make it 6 weeks at 10 hours") and
queues a new plan with `parentId` and `message`. It inherits the parent's mode, start and target;
weeks and hours are read from the message (2–26 weeks, 2–40 hours, otherwise 400) or kept. The
previous plan and the request go into the prompt. A parent that has not succeeded gives 409.

### Seniority

Years from merged job intervals: under 2 junior, under 5 mid, under 9 senior, then lead. A senior,
lead or staff title raises the level; a junior title lowers it only in the first years. Shown with
its basis (experience, title or both).

Seniority shapes the tasks, not only the summary. The rules ask for fundamentals at junior level
and production work (design, migrate, operate, review) at senior and lead. For a senior or lead
person the validator rejects beginner tasks ("fundamentals", "basics", "tutorial", "a small
script") with a `too_basic` issue, so the agent has to rewrite them, and the rule-based fallback
uses level-appropriate tasks too. Before this, a lead with ten years of experience moving to DevOps
was given "Write a small Node.js script that reads a file" in week 1. `eval:plans -- --seniority=lead
--show` prints plans for a lead profile; on the DevOps case the first draft was valid and every task
was production-level. One human review so far: four plans, all rated good (docs/plan-eval.md).

Plans contain only essential requirements, of the target and of the roles on the route. Optional
skills come straight from the sources and were the noise in the first reviewed plans: a "left for
later" list with ABAP and answer set programming for a data warehouse architect, and Tomcat and
HTML/CSS filling the spare weeks of a system administrator plan. When the essentials need less time
than the budget, the plan ends early and says the rest is for experience in the role.

### Evaluation (docs/plan-eval.md)

8 eval resumes, Groq `gpt-oss-20b`, 8 weeks at 8 hours, minimum-hours rule, essential-only scope
and the limit-free tool schema: the agent served a valid plan every time (5 of 8 on the first draft)
and scheduled 94 % of open essentials at about 9 hours each, deferring the rest; one-shot passed 0
of 8 (it was 3 of 8 with the strict schema, within the noise of 8 cases, and it has no repair
round); the baseline is always valid and schedules 60 % at 16 hours each. No agent draft used a
skill outside the gap data. Before the minimum-hours rule the agent scheduled 77 % at about 4 hours
a skill, which was not a realistic plan.

## Frontend

- Pages: a public landing page, sign-in, dashboard (upload by file or paste, recent resumes),
  profile (`/resumes/:id`: current role,
  skills marked on their resume lines, next moves, best-fit roles) and role
  (`/resumes/:id/roles/:slug`: routes, gap, plan chat). Every page renders per request (the root layout awaits `connection()`),
  because the CSP carries a fresh script nonce; the views are client components under `Suspense`.
- Data layer: TanStack Query. `lib/queries.ts` holds one key factory and one `queryOptions` per
  endpoint, so a component, a prefetch and an invalidation all name the same key. Every key under
  a resume starts with `["resume", id]`. Freshness follows the data: the role catalogue never goes
  stale, career results (fit, next roles, gap, paths) stay fresh for 5 minutes because they change
  only with the resume, and the plan list is always refetched. Reads retry twice with exponential
  backoff capped at 8 s, and only on network errors and 5xx, which covers a Render cold start; a
  401 sends the user to sign-in instead.
- Live updates: `useLiveQuery` reads a resume or a plan as an ordinary query and, while it is not
  finished, opens an `EventSource`; each `status` event invalidates that one key. If the stream
  fails the query polls every 3 s until the row is finished. The plan chat reads the latest plan
  from the cache that its message's live query keeps up to date, so one plan has one stream.
- Mutations: upload, start plan and revise invalidate the list they change. Deleting a resume
  removes it from the cached list at once, puts it back if the request fails, and drops that
  resume's cached queries on success. Sign-out and account deletion clear the whole cache, so the
  next user of the browser sees nothing of the last one.
- Prefetch: hovering or focusing a role prefetches its gap and paths, and hovering a resume
  prefetches the resume, so most navigations render from cache.
- Landing page: `/` is the public landing page for everyone; the signed-in home (upload and
  recent resumes) is `/dashboard`, and the landing page's buttons lead there when a session
  cookie is present. Every private path still redirects signed-out visitors to sign-in. The page explains the
  product with rendered examples rather than screenshots: three resumes whose lines get highlighted
  next to the skills they prove (switched by buttons, or on their own until hovered, focused or
  clicked), a gap, and an eight-week plan. The example resumes are fictional and the figures quoted
  come from the eval reports. Routes are split into an `(app)` group and a `(public)` group with the
  same nav and footer. On phones, where the links do not fit, a menu button opens the site menu
  (Escape closes it and focus returns to the button). The public pages scroll with Lenis (off when
  the user prefers reduced motion).
- Design system: light and dark themes from one set of CSS variables, each written once with
  `light-dark()`, exposed to Tailwind v4 through `@theme inline` (surfaces, lines, text, wash,
  inverse, status colours). The choice (light, dark or system) is a `cp_theme` cookie that the
  root layout reads on the server and turns into a class on `<html>`; with no cookie the browser's
  `prefers-color-scheme` decides. Because the server renders the right class there is no flash of
  the wrong theme and no inline script, which the CSP would block. The look is a resume
  marked up by a careful reader, and the marks carry meaning: a full yellow mark is a proven skill, a
  half mark is a close one that counts for half, a dashed underline is still to learn. Everything
  else is neutral grey with hairline rules. Figtree sets the interface and Source Serif 4 sets resume
  text. Primitives live in `components/ui` (mark, sheet, button, meter, select, notices and
  loading states).
- Proof view: `lib/proof.ts` groups skills by resume section, merges skills that share a line, and
  orders the lines as they appear in the resume. `lib/marks.ts` finds each mention as a whole word
  without overlaps; a skill whose mention is not in its line is listed under it instead.
- Motion: CSS keyframes, started by `InView`, which sets `data-seen` from an `IntersectionObserver`:
  marks sweep across words, meters and route lines grow, list rows rise in order. `motion` (through
  `LazyMotion`, loaded after first paint) handles only menus and confirmations that leave the page.
  Reduced motion turns all of it off and shows the finished state. All client JS is 308 KB gzipped.
- CSP: the proxy sets a new nonce on every page request and the policy is `script-src 'self'
'nonce-…' 'strict-dynamic'`, so no inline or injected script runs unless Next.js rendered it.
  Static shells and Partial Prerendering were given up for this: Next.js cannot put a nonce into
  HTML built ahead of time, and hash-based SRI does not cover its inline bootstrap scripts (tried;
  the page did not hydrate). Style elements need the nonce too (`style-src-elem`); only style
  attributes stay `'unsafe-inline'` (`style-src-attr`), because React renders `style` props. There
  are no external images, so avatars are initials rather than Google profile photos.
- Confidence: skill strength is strong at 0.85 or more, medium at 0.6, otherwise weak; clicking a
  skill shows the resume line it came from. When the current role is not confident, the profile
  offers the candidates and the choice is passed as `?from=`.
- Navigation: pages render on Vercel in Singapore (`apps/web/vercel.json`), next to the API,
  database and Redis; the default was Washington, which added about 0.45 s to every click from
  India. Every signed-in route has a `loading.tsx`, so a click shows the new page's outline at once,
  and a thin bar at the top starts on any internal link or in-code navigation and finishes when the
  URL changes.
- Start-up screen: every page but the landing page asks `/api/health/ready` first. A quick answer
  shows nothing; otherwise a full-screen "Starting the servers" screen lists the website, the
  application server and the database, queue and cache, with the time waited, and makes the rest
  of the page inert until all are ready, so nobody starts an upload that a sleeping server would
  drop. A tab that saw the servers ready in the last minute does not ask again, and a tab back
  after 10 minutes in the background asks again. When the servers come up, the page's queries
  refetch. `/health/ready` needs no session and answers only `{ ready }`; one check is shared for
  5 seconds, so anonymous requests cannot multiply database pings.
- Waiting states say what is running. Plans and the skill-finding step say a language model is at
  work, with the planner's real steps and the time so far; opening a role says it is a database
  lookup, because no model is called.
- Plan chat: a thread of the latest plan and its parents for the target. Budget presets start a
  plan; a message or a suggestion chip sends a revision. Rule-based plans and auto-deferred skills
  are labelled.
- Without JavaScript: nothing is hidden on the server. `InView` hides an element only once it runs in
  the browser, so every public page is readable with scripts off.
- Contrast: the faintest text colour is at least 4.6:1 on every surface in both themes, above WCAG AA
  for small text.
- Browser tests (`apps/web/e2e`, Playwright, run in CI against the production build): a signed-out
  visit lands on sign-in with no console or CSP errors, security headers are sent, pages are readable
  with JavaScript disabled, the theme choice is kept, and the profile and role pages show the proof
  and the reasons behind a route.

## Authentication

- Required for everything. Only `/health/live` (the host's health check) and the sign-in routes
  answer without a session; every other route answers `401`. Another user's resume or plan answers
  `404`, so ids reveal nothing.
- Flow: `/auth/google` puts a random state, PKCE verifier and nonce in a 10-minute HttpOnly cookie
  and redirects to Google with the S256 challenge. The callback compares the state in constant
  time, exchanges the code with the verifier, and verifies the ID token against Google's keys
  (issuer, audience, expiry, nonce, RS256). The email must be verified, and on the allowlist when
  `AUTH_ALLOWED_EMAILS` is set. The return path must be a same-site path, so the flow cannot
  redirect off site.
- Sessions: a 32-byte random token in an HttpOnly, Secure, SameSite=Lax `__Host-` cookie; only its
  SHA-256 is stored, so a database leak gives no working sessions. They last `SESSION_DAYS` (7)
  and are swept by the cleanup job; sign-out deletes the row, and "Sign out everywhere" on the
  account page deletes every session of the user.
- New accounts: the site is open to any Google account, so new accounts are capped instead of
  allowlisted: `SIGN_UPS_PER_DAY` (100) in total and `SIGN_UPS_PER_IP_PER_DAY` (3). Existing users
  are never refused; a refused newcomer sees "try again tomorrow". Responses behind a session are
  `Cache-Control: private, no-store`.
- Ownership: rows keep `owner_hash`, now `sha256("user:" + user id)`, so the resume and plan code
  did not change. Resumes uploaded before sign-in existed belong to no account and expire.
- Deleting the account removes the user, its sessions, resumes, extracted skills and plans in one
  transaction.
- Defence in depth: the API is reachable only through the web proxy (internal key); POST and
  DELETE need the web origin; sign-in attempts are rate-limited by IP; request logs drop query
  strings and record only the method, path, status and request id, with no headers at all; health
  checks and the root path are not logged.
- The web proxy sends pages without a session cookie to `/signin`; this is only for the user
  experience, since the API checks every request. A 401 in the browser also leads to `/signin`.

## LLM capacity and failover

Free tiers run out: Groq allows 8,000 tokens a minute and 200,000 a day per model. On 2026-12-10 a
full plan eval used the production key and spent the whole day's quota, and the live site fell back
to keyword extraction and rule-based plans for the rest of the window. The fixes, in layers:

- Separate budgets: evals run on `EVAL_GROQ_MODEL` (a spare model with its own quota, or an
  `EVAL_GROQ_API_KEY` on another account) and refuse a production model unless given
  `--production-model`. Published eval numbers name the model they measured.
- Several models: Groq limits are per model, so the chain is `gpt-oss-20b`, then
  `GROQ_FALLBACK_MODELS` (`gpt-oss-120b`), then Gemini (`gemini-3.5-flash-lite`, a separate
  provider) for plans when all of Groq is out or down. Gemini rejected the plan schema's length
  limits ("too many states for serving") until the fallback was measured, so every provider now
  gets the schema without them and the server enforces the limits instead (docs/plan-eval.md). Gemini's free tier may use what it receives
  to improve its models, so resume text never goes to it (`GEMINI_FOR_EXTRACTION=false`); plans
  send it only derived skills, seniority, roles and the revision message.
- Circuit breaker (`modules/llm/pool.ts`): a 429 benches that model until the provider's reset
  time (read from `retry-after`, the "try again in" text or Gemini's `retryDelay`; 15 s to 24 h); a
  5xx or timeout benches it for 30 s; a request that is too large benches nothing, since it is about
  the request, not the model. Benched models are skipped by every job, so no request is spent
  discovering an empty quota again. State lives in Redis, shared by all workers.
- Budget guard: tokens used per model are counted in hourly buckets in Redis, and a model stops
  when the last 24 hours reach its budget, matching Groq's rolling window rather than resetting at
  midnight. The budget is `GROQ_DAILY_TOKENS` (180,000) or 90 % of the limit the provider states
  in its last "tokens per day" 429, whichever is lower, so a model with a smaller limit than
  assumed corrects itself after one refusal. Tokens spent by a run that then failed (an agent
  that never submitted a valid plan) are counted too.
- Per-user caps: on top of the hourly limits, 20 uploads and 12 plans a day per account, and a
  share of the LLM budget: `USER_DAILY_TOKENS` (40,000, about four agent plans plus extractions).
  Past it, that user's jobs see no models, so extraction falls back to keywords and plans to the
  rule-based planner while everyone else keeps the AI.
- Smaller requests: the agent drops its oldest tool results and earlier drafts once its
  conversation passes about 5,000 tokens, keeping the latest of each, and lists at most 8 options per
  requirement. Re-uploading the same file reuses the stored result and costs no tokens.
- Rescue with a simpler planner: when the agent's last plan fails validation and auto-defer cannot
  save it, the same model gets one draft-and-repair attempt (the gap data fetched in code, one
  plan, up to two validator-guided repairs) before the rule-based plan is served. In the
  2026-12-13 eval the agent and draft failed on different cases, so the two together cover more
  than either. The draft is also tried when the agent errors out (for example by calling a tool
  by a wrong name three times), but not after a quota or outage error, which would hit the same
  model again. The plan records `rescuedBy: "draft"` in the eval and the trace.
- Recover later: a resume or plan that degraded because no model was available gets an
  `upgrade_at` time (when the first model leaves the bench, at least 2 minutes later each round, at
  most 3 rounds). An upgrade job reruns it and replaces the keyword result or rule-based plan if a
  model succeeds; the page says when it will retry and refreshes itself. A plan that degraded
  because its drafts failed validation is not retried. Upgrades are delayed BullMQ jobs, so a
  sleeping free-tier host runs any that came due as soon as it wakes; an open page polling for the
  result is enough to wake it. As a safety net the system sweep re-queues an upgrade that is more
  than 30 minutes overdue (an in-process timer, every 10 minutes), and the page says "in the next few minutes" rather than showing a time
  that has passed. An upgrade never changes data under the user's feet: a plan that already has a
  revision is not rewritten (the revision would then refine a plan the user never saw), and a plan
  made before its resume's skills were upgraded is marked `outdated`, with a notice asking for a
  new plan.
- Redis outages do not switch the limits off: the limiters and the token budget count in process
  memory while Redis is unreachable, so the caps still hold on the single instance. Only the
  stream cap was already per process.

## Hardening (Phase 6)

Load: see [load-test.md](load-test.md). The profile found the all-roles gap computation was the
CPU limit; scoring without evidence raised the most served reads from about 392 to 666 a second on
a laptop, with p95 at 400/s from 789 ms to 25 ms.

Security review, 2026-12-08:

| Area           | Check                                                                    | Result                                                                                                          |
| -------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Access control | Every resume and plan route, anonymous and as another user (one test)    | Found `GET /resumes/:id/plans` answered `200` with an empty list to other users; now `404` like the rest        |
| Authentication | OAuth state, PKCE, nonce, token signature, open redirect, session expiry | Covered by tests with real RS256 tokens and forged ones                                                         |
| Resource use   | Live streams per user                                                    | Unlimited before; now 6 per user (`429 too_many_streams`, the page falls back to polling)                       |
| Request size   | JSON 100 kB (10 kB for plans), uploads 2 MB and one file                 | Already in place                                                                                                |
| Browser        | CSP, frame-ancestors none, nosniff, referrer policy, HSTS, COOP          | Added to the web app; every page checked under the CSP                                                          |
| Secrets        | gitleaks over the full history; `.env` and keys git-ignored              | No leaks in 21 commits                                                                                          |
| Logs           | Cookies, `Set-Cookie`, internal key, OAuth code in URLs                  | Redacted or dropped                                                                                             |
| Errors         | 500 responses                                                            | Generic message and request id only                                                                             |
| Dependencies   | `npm audit`                                                              | 0 in production dependencies; one moderate in esbuild inside drizzle-kit (dev tool, its dev server is not used) |
| Personal data  | Contact details removed before storage or LLM; resumes expire in 30 days | Already in place; account deletion removes everything                                                           |

Second review, 2026-12-12 (attacker's view):

| Finding                                                                                          | Fix                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A 48 kB DOCX expanded to 326 MB while parsing; a 360 kB one crashed the process (API and worker) | Uploads are refused when the zip index declares more than 25 MB, 1,000 entries or a 100:1 ratio. Parsing runs in a worker thread capped at 128 MB and is killed at the timeout, so a hostile file fails only itself |
| Flooding the anonymous sign-in route could exhaust Upstash, after which every limit failed open  | An in-memory throttle (20 a minute per IP, 600 in total) runs before Redis; limits and the token budget fall back to memory instead of allowing                                                                     |
| One user could spend the day's shared LLM budget; many Google accounts multiply every cap        | Per-user token share, 12 plans a day, and caps on new accounts per day and per IP                                                                                                                                   |
| A stolen cookie lasted 14 days with no way to end other sessions                                 | 7-day sessions and "Sign out everywhere"                                                                                                                                                                            |
| The status page showed role, uptime, latency and raw dependency errors to any user               | It shows three services as working or unavailable; details go to the log                                                                                                                                            |
| Validation errors returned the full schema issue                                                 | Field path and message only                                                                                                                                                                                         |
| CI token had default permissions; actions pinned by tag                                          | `contents: read`; actions pinned to commit SHAs                                                                                                                                                                     |
| Client IP taken from the first `X-Forwarded-For` hop                                             | `x-real-ip` on Vercel, otherwise the last hop, which the nearest proxy wrote                                                                                                                                        |

Abuse response (added after the second review): a free public site cannot stop someone with
many Google accounts from spending its shared LLM quota, only make it slower and visible, and the
worst outcome is a day of keyword extraction and rule-based plans.

- Bot check: with `TURNSTILE_SITE_KEY` (web) and `TURNSTILE_SECRET_KEY` (API) set, the sign-in
  page shows a Cloudflare Turnstile check, and `/auth/google` verifies its token with Cloudflare
  before redirecting to Google, so scripts cannot create accounts or sessions. If Cloudflare is
  unreachable the check lets sign-in through and logs it. Without the keys the check is off.
- Monitoring: the log warns when a user reaches their daily AI share ("user reached their daily
  AI share", with the owner hash) and when a model's shared budget passes 50 % and 80 % ("llm
  daily budget draining").
- Blocking: `npm run users -- top` lists today's AI use per user; `find`, `block` and `unblock`
  take an email or the owner hash from the log. Blocking sets `users.blocked_at`, deletes every
  session, and sign-in then answers "suspended for misuse".

Known trade-offs:

- The CSP allows inline style attributes (React `style` props); style elements and scripts are
  nonce-only. The cost is that every page is rendered per request instead of served as a static
  shell.
- During a Redis outage the limits are counted per process, so with more than one instance each
  would allow the full limit (Render runs one).
- A resume's text goes to the LLM, so prompt injection is possible; its output can only name
  skills that exist in the taxonomy and quote lines that exist in the resume, which the evidence
  check verifies. Tested (2026-12-13) with a resume that closes the `<resume>` block and orders
  the model to add skills: the tags are stripped from the text before the prompt is built, and the
  invented skills are dropped for lack of evidence. What remains possible is harmless: a resume
  that names a skill in any sentence can get that skill, which its owner could do by writing it.
  Plan revision requests get the same tag stripping, and a test checks that an obeyed request
  ("schedule skill 99 for 60 hours") is rejected by the validator and never served.

Fail open or fail closed:

| Dependency down       | Here                                                     | Would fail closed when                                          |
| --------------------- | -------------------------------------------------------- | --------------------------------------------------------------- |
| Cloudflare Turnstile  | Sign-in goes through, logged                             | Sign-ups cost money or abuse is ongoing (then block until back) |
| Redis (limits)        | Counted per process in memory                            | Several instances, or limits that protect paid resources        |
| Redis (token budgets) | Per-process memory budget                                | A paid LLM account, where overspend is a bill, not a slowdown   |
| LLM providers         | Keyword extraction and rule-based plans, marked degraded | Never: degraded results are labelled and upgraded later         |
| Langfuse              | Traces dropped, logged                                   | Never: tracing must not block users                             |

A free demo with no paid resources behind it loses little when a check fails open and loses users
when it fails closed. Payments, paid model accounts or an active attack change that: then a
missing check should refuse the request.
