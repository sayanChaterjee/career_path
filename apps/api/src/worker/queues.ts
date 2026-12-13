import type { JobsOptions } from "bullmq";

export const QUEUES = {
  extraction: "extraction",
} as const;

export const LEGACY_SYSTEM_QUEUE = "system";
export const PING_JOB = "ping";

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
  upgrade?: number;
}

export interface PlanJob {
  planId: string;
  upgrade?: number;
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
export const CLEANUP_EVERY_MS = 3600_000;
export const SWEEP_EVERY_MS = 10 * 60_000;
export const STUCK_AFTER_MS = 15 * 60_000;

export const MAX_UPGRADES = 3;

export const UPGRADE_JOB_OPTIONS: JobsOptions = {
  attempts: 1,
  removeOnComplete: { age: 3600, count: 1000 },
  removeOnFail: { age: 24 * 3600 },
};

export const OVERDUE_UPGRADE_MS = 30 * 60_000;
