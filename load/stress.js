import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.API_URL || "http://localhost:4000";
const KEY = __ENV.INTERNAL_API_KEY || "";
const COOKIE = __ENV.COOKIE_NAME || "__Host-cp_session";
const TOKENS = JSON.parse(open("./.sessions.json"));
const RATE = Number(__ENV.RATE || 100);
const USERS = 50;

export const options = {
  scenarios: {
    reads: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: "40s",
      preAllocatedVUs: Math.min(RATE, 400),
      maxVUs: 1000,
    },
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

const headers = (token) => ({ cookie: `${COOKIE}=${token}`, "x-internal-key": KEY });

export function setup() {
  const ids = [];
  for (let i = 0; i < USERS; i++) {
    const res = http.get(`${BASE}/resumes`, { headers: headers(TOKENS[i]) });
    ids.push(res.json("items.0.id"));
  }
  return { ids };
}

export default function ({ ids }) {
  const i = Math.floor(Math.random() * USERS);
  const id = ids[i];
  const paths = [
    `/resumes/${id}`,
    `/resumes/${id}/fit`,
    `/resumes/${id}/gap?role=backend-developer`,
    `/resumes/${id}/paths?to=backend-developer`,
    `/resumes/${id}/next-roles`,
  ];
  const path = paths[Math.floor(Math.random() * paths.length)];
  const res = http.get(`${BASE}${path}`, { headers: headers(TOKENS[i]) });
  check(res, { ok: (r) => r.status === 200 });
}
