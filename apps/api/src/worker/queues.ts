import type { JobsOptions } from "bullmq";

export const QUEUES = {
  system: "system",
  extraction: "extraction",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface PingJob {
  sentAt: string;
}

export interface PingResult {
  receivedAt: string;
  latencyMs: number;
}

export interface ExtractionJob {
  resumeId: string;
}

export interface PlanJob {
  planId: string;
}

export const PLAN_JOB = "plan";

export const PLAN_JOB_OPTIONS: JobsOptions = {
  attempts: 2,
  backoff: { type: "fixed", delay: 15_000 },
  removeOnComplete: { age: 3600, count: 1000 },
  removeOnFail: { age: 24 * 3600 },
};

export type ExtractionProgress = { status: "parsing" | "extracting" | "matching" };

export const EXTRACTION_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000 },
  removeOnComplete: { age: 3600, count: 1000 },
  removeOnFail: { age: 24 * 3600 },
};

export const CLEANUP_JOB = "cleanup-expired-resumes";
export const SWEEP_JOB = "requeue-stuck-resumes";
export const STUCK_AFTER_MS = 15 * 60_000;
