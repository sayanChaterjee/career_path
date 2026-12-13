import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { priceOf } from "../llm/cost";

export type Generation = {
  name: string;
  model: string;
  input: unknown;
  output: unknown;
  startTime: Date;
  endTime: Date;
  usage: { input: number; output: number };
};

export type Span = {
  name: string;
  input: unknown;
  output: unknown;
  startTime: Date;
  endTime: Date;
};

export type Trace = {
  id: string;
  generation: (g: Generation) => void;
  span: (s: Span) => void;
  end: (output: unknown) => Promise<void>;
};

export type Tracer = {
  trace: (name: string, input: unknown, metadata?: Record<string, unknown>) => Trace;
};

function generationUsage(g: Generation) {
  const price = priceOf(g.model);
  if (!price) return { input: g.usage.input, output: g.usage.output, unit: "TOKENS" };
  const inputCost = (g.usage.input * price.input) / 1_000_000;
  const outputCost = (g.usage.output * price.output) / 1_000_000;
  return {
    input: g.usage.input,
    output: g.usage.output,
    unit: "TOKENS",
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
  };
}

export const noopTracer: Tracer = {
  trace: () => ({
    id: randomUUID(),
    generation: () => undefined,
    span: () => undefined,
    end: async () => undefined,
  }),
};

export function langfuseTracer({
  host,
  publicKey,
  secretKey,
  logger,
  fetchImpl = fetch,
}: {
  host: string;
  publicKey: string;
  secretKey: string;
  logger: Logger;
  fetchImpl?: typeof fetch;
}): Tracer {
  const auth = `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString("base64")}`;
  const url = `${host.replace(/\/$/, "")}/api/public/ingestion`;
  return {
    trace(name, input, metadata) {
      const traceId = randomUUID();
      const started = new Date();
      const events: unknown[] = [];
      const event = (type: string, body: Record<string, unknown>, at = new Date()) =>
        events.push({ id: randomUUID(), timestamp: at.toISOString(), type, body });
      return {
        id: traceId,
        generation(g) {
          event(
            "generation-create",
            {
              id: randomUUID(),
              traceId,
              name: g.name,
              model: g.model,
              input: g.input,
              output: g.output,
              startTime: g.startTime.toISOString(),
              endTime: g.endTime.toISOString(),
              usage: generationUsage(g),
            },
            g.endTime,
          );
        },
        span(s) {
          event(
            "span-create",
            {
              id: randomUUID(),
              traceId,
              name: s.name,
              input: s.input,
              output: s.output,
              startTime: s.startTime.toISOString(),
              endTime: s.endTime.toISOString(),
            },
            s.endTime,
          );
        },
        async end(output) {
          event("trace-create", { id: traceId, name, input, output, metadata }, started);
          try {
            const res = await fetchImpl(url, {
              method: "POST",
              headers: { authorization: auth, "content-type": "application/json" },
              body: JSON.stringify({ batch: events }),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) logger.warn({ status: res.status }, "langfuse ingestion failed");
          } catch (err) {
            logger.warn({ err: (err as Error).message }, "langfuse ingestion failed");
          }
        },
      };
    },
  };
}
