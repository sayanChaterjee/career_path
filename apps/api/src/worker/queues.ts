export const QUEUES = {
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
