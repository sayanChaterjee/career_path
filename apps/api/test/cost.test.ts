import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env";
import { configurePrices, costUsd } from "../src/modules/llm/cost";
import { langfuseTracer } from "../src/modules/plans/tracer";

afterEach(() => configurePrices());

describe("costUsd", () => {
  it("prices tokens per million from the table", () => {
    expect(costUsd("gemini-3.5-flash-lite", 1_000_000, 1_000_000)).toBeCloseTo(2.8);
    expect(costUsd("openai/gpt-oss-20b", 1000, 0)).toBeCloseTo(0.00017);
  });

  it("counts an unpriced model, such as a local one, as free", () => {
    expect(costUsd("qwen3:4b", 5000, 5000)).toBe(0);
  });

  it("lets LLM_PRICES override and extend the table", () => {
    const env = loadEnv({
      DATABASE_URL: "postgres://u:p@localhost:5433/db",
      REDIS_QUEUE_URL: "redis://localhost:6380",
      REDIS_CACHE_URL: "redis://localhost:6381",
      LLM_PRICES: '{"openai/gpt-oss-20b":{"input":1,"output":2},"x":{"input":3,"output":0}}',
    });
    configurePrices(env.LLM_PRICES);
    expect(costUsd("openai/gpt-oss-20b", 1_000_000, 1_000_000)).toBe(3);
    expect(costUsd("x", 1_000_000, 0)).toBe(3);
    expect(costUsd("gemini-3.5-flash-lite", 1_000_000, 0)).toBeCloseTo(0.3);
  });

  it("rejects LLM_PRICES that is not JSON", () => {
    expect(() =>
      loadEnv({
        DATABASE_URL: "postgres://u:p@localhost:5433/db",
        REDIS_QUEUE_URL: "redis://localhost:6380",
        REDIS_CACHE_URL: "redis://localhost:6381",
        LLM_PRICES: "cheap",
      }),
    ).toThrow(/LLM_PRICES/);
  });
});

describe("langfuse generations", () => {
  it("carry the cost of priced models", async () => {
    let body = "";
    const tracer = langfuseTracer({
      host: "https://langfuse.test",
      publicKey: "pk",
      secretKey: "sk",
      logger: pino({ level: "silent" }),
      fetchImpl: (async (_url: string, init: RequestInit) => {
        body = String(init.body);
        return new Response(null, { status: 207 });
      }) as typeof fetch,
    });
    const trace = tracer.trace("plan:agent", {});
    const at = new Date();
    trace.generation({
      name: "step",
      model: "gemini-3.5-flash-lite",
      input: null,
      output: null,
      startTime: at,
      endTime: at,
      usage: { input: 1_000_000, output: 100_000 },
    });
    await trace.end(null);
    const generation = (
      JSON.parse(body) as { batch: { type: string; body: { usage: Record<string, unknown> } }[] }
    ).batch.find((e) => e.type === "generation-create")!;
    expect(generation.body.usage).toMatchObject({ inputCost: 0.3, totalCost: 0.55 });
  });
});
