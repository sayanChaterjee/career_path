/** Queue names in one place so producers and consumers cannot drift apart. */
export const QUEUES = {
  /** Infrastructure checks (round-trip pings). Real queues arrive in Phase 2. */
  system: "system",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface PingJob {
  sentAt: string;
}

export interface PingResult {
  receivedAt: string;
  latencyMs: number;
}
