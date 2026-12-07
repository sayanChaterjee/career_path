import type { Seniority, SeniorityLevel } from "@careerpath/contracts";

export type Experience = {
  title: string;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
};

const LEAD = /\b(lead|principal|staff|head|chief|director|manager|architect)\b/i;
const SENIOR = /\b(senior|sr\.?)\b/i;
const JUNIOR = /\b(junior|jr\.?|graduate|intern|internship|trainee|apprentice|entry[- ]level)\b/i;
const ORDER: SeniorityLevel[] = ["junior", "mid", "senior", "lead"];

function month(value: string | null): number | null {
  const m = value?.match(/(\d{4})(?:-(\d{1,2}))?/);
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 1960 || year > 2100) return null;
  return year * 12 + (m[2] ? Math.min(Math.max(Number(m[2]), 1), 12) - 1 : 0);
}

export function experienceYears(jobs: Experience[], now = new Date()): number | null {
  const today = now.getFullYear() * 12 + now.getMonth();
  const spans: [number, number][] = [];
  for (const job of jobs) {
    const start = month(job.startDate);
    const end = job.isCurrent ? today : month(job.endDate);
    if (start === null || end === null || end < start) continue;
    spans.push([start, Math.min(end, today)]);
  }
  if (spans.length === 0) return null;
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [from, to] = spans[0]!;
  for (const [s, e] of spans.slice(1)) {
    if (s <= to) to = Math.max(to, e);
    else {
      total += to - from;
      [from, to] = [s, e];
    }
  }
  total += to - from;
  return Math.round((total / 12) * 10) / 10;
}

function fromYears(years: number): SeniorityLevel {
  if (years < 2) return "junior";
  if (years < 5) return "mid";
  if (years < 9) return "senior";
  return "lead";
}

export function estimateSeniority(jobs: Experience[], now = new Date()): Seniority {
  const years = experienceYears(jobs, now);
  const latest = jobs.find((j) => j.isCurrent)?.title ?? jobs[0]?.title ?? null;
  let level: SeniorityLevel | null = years === null ? null : fromYears(years);
  let basis: Seniority["basis"] = years === null ? "unknown" : "experience";
  if (latest) {
    const titled: SeniorityLevel | null = LEAD.test(latest)
      ? "lead"
      : SENIOR.test(latest)
        ? "senior"
        : JUNIOR.test(latest)
          ? "junior"
          : null;
    if (titled === "junior" && (level === null || ORDER.indexOf(level) <= 1)) {
      level = "junior";
      basis = years === null ? "title" : basis;
    } else if (titled && titled !== "junior") {
      if (level === null || ORDER.indexOf(titled) > ORDER.indexOf(level)) {
        level = titled;
        basis = years === null ? "title" : "experience_and_title";
      }
    }
  }
  return { level, years, basis };
}
