import { EventEmitter } from "node:events";
import type { QueueEvents } from "bullmq";

export type ProgressHub = {
  subscribe: (resumeId: string, listener: () => void) => () => void;
};

export function createProgressHub(events: QueueEvents): ProgressHub {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);
  const ping = ({ jobId }: { jobId: string }) => emitter.emit(jobId);
  events.on("progress", ping);
  events.on("completed", ping);
  events.on("failed", ping);
  events.on("retries-exhausted", ping);
  return {
    subscribe(resumeId, listener) {
      emitter.on(resumeId, listener);
      return () => emitter.off(resumeId, listener);
    },
  };
}

export const noopProgressHub: ProgressHub = { subscribe: () => () => undefined };
