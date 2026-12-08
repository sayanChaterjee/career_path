import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Counter } from "k6/metrics";
import exec from "k6/execution";

const BASE = __ENV.API_URL || "http://localhost:4000";
const KEY = __ENV.INTERNAL_API_KEY || "";
const COOKIE = __ENV.COOKIE_NAME || "__Host-cp_session";
const TOKENS = JSON.parse(open("./.sessions.json"));
const BROWSERS = 50;
const TARGET = "backend-developer";

const extraction = new Trend("extraction_ms", true);
const planning = new Trend("plan_ms", true);
const unfinished = new Counter("unfinished_jobs");

export const options = {
  setupTimeout: "5m",
  scenarios: {
    browse: {
      executor: "ramping-vus",
      exec: "browse",
      startVUs: 0,
      stages: [
        { duration: "30s", target: BROWSERS },
        { duration: "90s", target: BROWSERS },
        { duration: "10s", target: 0 },
      ],
    },
    upload: {
      executor: "constant-arrival-rate",
      exec: "upload",
      startTime: "30s",
      rate: 2,
      timeUnit: "1s",
      duration: "60s",
      preAllocatedVUs: 20,
      maxVUs: 80,
    },
    plan: {
      executor: "constant-arrival-rate",
      exec: "plan",
      startTime: "30s",
      rate: 1,
      timeUnit: "1s",
      duration: "60s",
      preAllocatedVUs: 10,
      maxVUs: 40,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:read}": ["p(95)<500"],
    "http_req_duration{kind:write}": ["p(95)<800"],
    unfinished_jobs: ["count==0"],
  },
};

const RESUME = `SUMMARY
Backend engineer with five years building payment and ledger services.

SKILLS
Java, Spring Boot, PostgreSQL, Redis, Docker, Kubernetes, Kafka, REST APIs, Git, Linux, AWS

EXPERIENCE
Software Engineer, Example Payments, 2021 - present
- Built ledger services in Java and Spring Boot on PostgreSQL with Redis caching.
- Ran services on Docker and Kubernetes on AWS, with Kafka for events.
Junior Developer, Example Labs, 2019 - 2021
- Wrote REST APIs and automated deployments on Linux with Git based workflows.`;

function params(token, kind, name, extra = {}) {
  return {
    headers: {
      cookie: `${COOKIE}=${token}`,
      "x-internal-key": KEY,
      origin: __ENV.WEB_ORIGIN || "http://localhost:3100",
      ...extra,
    },
    tags: { kind, name },
  };
}

function waitFor(path, token, name, limitMs) {
  const started = Date.now();
  while (Date.now() - started < limitMs) {
    const res = http.get(`${BASE}${path}`, params(token, "poll", name));
    const status = res.status === 200 ? res.json("status") : null;
    if (status === "succeeded" || status === "failed") return { status, ms: Date.now() - started };
    sleep(0.25);
  }
  return { status: "timeout", ms: Date.now() - started };
}

function uploadResume(token, unique) {
  const res = http.post(
    `${BASE}/resumes`,
    JSON.stringify({ text: `${RESUME}\nReference ${unique}` }),
    params(token, "write", "POST /resumes", { "content-type": "application/json" }),
  );
  check(res, { "upload accepted": (r) => r.status === 202 || r.status === 200 });
  return res.status === 202 || res.status === 200 ? res.json("id") : null;
}

export function setup() {
  const ids = [];
  for (let i = 0; i < BROWSERS; i++) {
    const id = uploadResume(TOKENS[i], `setup-${i}-${Date.now()}`);
    ids.push(id);
  }
  for (let i = 0; i < BROWSERS; i++) {
    const done = waitFor(`/resumes/${ids[i]}`, TOKENS[i], "setup poll", 240_000);
    if (done.status !== "succeeded") throw new Error(`setup resume ${i} ended ${done.status}`);
  }
  return { ids };
}

export function browse({ ids }) {
  const i = (exec.vu.idInTest - 1) % BROWSERS;
  const token = TOKENS[i];
  const id = ids[i];
  const reads = [
    [`/resumes`, "GET /resumes"],
    [`/resumes/${id}`, "GET /resumes/:id"],
    [`/resumes/${id}/current-role`, "GET current-role"],
    [`/resumes/${id}/next-roles`, "GET next-roles"],
    [`/resumes/${id}/fit`, "GET fit"],
    [`/resumes/${id}/gap?role=${TARGET}`, "GET gap"],
    [`/resumes/${id}/paths?to=${TARGET}`, "GET paths"],
    [`/resumes/${id}/plans`, "GET plans"],
    [`/roles`, "GET /roles"],
  ];
  for (const [path, name] of reads) {
    const res = http.get(`${BASE}${path}`, params(token, "read", name));
    check(res, { "read ok": (r) => r.status === 200 });
    sleep(Math.random() * 0.5 + 0.25);
  }
}

export function upload() {
  const i = BROWSERS + (exec.scenario.iterationInTest % (TOKENS.length - BROWSERS));
  const token = TOKENS[i];
  const id = uploadResume(token, `${exec.scenario.iterationInTest}-${Date.now()}-${Math.random()}`);
  if (!id) return;
  const done = waitFor(`/resumes/${id}`, token, "GET /resumes/:id poll", 120_000);
  if (done.status === "succeeded") extraction.add(done.ms);
  else unfinished.add(1);
}

export function plan({ ids }) {
  const i = exec.scenario.iterationInTest % BROWSERS;
  const token = TOKENS[i];
  const res = http.post(
    `${BASE}/resumes/${ids[i]}/plans`,
    JSON.stringify({ target: TARGET, weeks: 8, hoursPerWeek: 8 }),
    params(token, "write", "POST plans", { "content-type": "application/json" }),
  );
  check(res, { "plan accepted": (r) => r.status === 202 });
  if (res.status !== 202) return;
  const planId = res.json("id");
  const done = waitFor(`/resumes/${ids[i]}/plans/${planId}`, token, "GET plan poll", 120_000);
  if (done.status === "succeeded") planning.add(done.ms);
  else unfinished.add(1);
}
