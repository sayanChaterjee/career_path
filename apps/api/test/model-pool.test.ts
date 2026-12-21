import { APICallError, RetryError } from "ai";
import { describe, expect, it } from "vitest";
import {
  cooldownFor,
  createModelPool,
  dailyLimitOf,
  memoryStore,
  MIN_COOLDOWN_MS,
  OUTAGE_COOLDOWN_MS,
  resilientStore,
  withOwnerBudget,
  type PoolStore,
} from "../src/modules/llm/pool";
import type { LlmCandidate } from "../src/modules/resumes/extraction/llm";

const model = (provider: "groq" | "gemini", name: string) =>
  ({ provider, model: name, languageModel: {} as never }) as LlmCandidate;

const groq20 = model("groq", "openai/gpt-oss-20b");
const groq120 = model("groq", "openai/gpt-oss-120b");
const gemini = model("gemini", "gemini-3.5-flash-lite");

const apiError = (statusCode: number, message: string, headers: Record<string, string> = {}) =>
  new APICallError({
    message,
    url: "http://x",
    requestBodyValues: {},
    statusCode,
    responseHeaders: headers,
    isRetryable: statusCode === 429,
  });

const HOUR = 3_600_000;

function clock(start = Date.UTC(2026, 11, 10, 12)) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("cooldownFor", () => {
  it("benches a model for the provider's quota reset time", () => {
    const daily = apiError(
      429,
      "Rate limit reached on tokens per day (TPD): Limit 200000. Please try again in 15m18s.",
    );
    expect(cooldownFor(daily)).toBe(15 * 60_000 + 18_000);
    expect(
      cooldownFor(new RetryError({ message: "x", reason: "maxRetriesExceeded", errors: [daily] })),
    ).toBe(15 * 60_000 + 18_000);
    expect(cooldownFor(apiError(429, "slow down", { "retry-after": "1" }))).toBe(MIN_COOLDOWN_MS);
    expect(cooldownFor(apiError(429, 'quota "retryDelay": "40s"'))).toBe(40_000);
  });

  it("does not bench a model for a request that was too large or invalid", () => {
    expect(cooldownFor(apiError(413, "Request too large for model"))).toBe(0);
    expect(cooldownFor(apiError(400, "Request too large for model on tokens per minute"))).toBe(0);
    expect(cooldownFor(apiError(400, "bad request"))).toBe(0);
  });

  it("benches briefly on outages", () => {
    expect(cooldownFor(apiError(503, "unavailable"))).toBe(OUTAGE_COOLDOWN_MS);
    expect(cooldownFor(new Error("The operation was aborted due to timeout"))).toBe(
      OUTAGE_COOLDOWN_MS,
    );
  });
});

describe("createModelPool", () => {
  it("skips a rate-limited model until its reset, keeping the order of the rest", async () => {
    const c = clock();
    const pool = createModelPool({ store: memoryStore(c.now), now: c.now });
    const models = [groq20, groq120, gemini];
    await pool.failed(groq20, apiError(429, "try again in 10m"));
    expect(await pool.available(models)).toEqual([groq120, gemini]);
    expect(await pool.nextAvailableIn(models)).toBe(0);
    expect(await pool.nextAvailableIn([groq20])).toBe(600_000);
    c.advance(600_001);
    expect(await pool.available(models)).toEqual(models);
  });

  it("stops using a model once its budget for the last 24 hours is spent", async () => {
    const c = clock();
    const events: string[] = [];
    const pool = createModelPool({
      store: memoryStore(c.now),
      now: c.now,
      dailyTokens: (m) => (m.provider === "groq" ? 10_000 : 0),
      onEvent: (e) => events.push(`${e.model} ${e.state}`),
    });
    await pool.succeeded(groq20, 6_000);
    c.advance(6 * HOUR);
    expect(await pool.available([groq20])).toEqual([groq20]);
    await pool.succeeded(groq20, 5_000);
    await pool.succeeded(gemini, 1_000_000);
    expect(await pool.available([groq20, gemini])).toEqual([gemini]);
    expect(events).toEqual(["groq:openai/gpt-oss-20b exhausted"]);
    expect(await pool.nextAvailableIn([groq20])).toBe(19 * HOUR);
    c.advance(19 * HOUR);
    expect(await pool.available([groq20])).toEqual([groq20]);
  });

  it("does not reset at midnight UTC", async () => {
    const c = clock(Date.UTC(2026, 11, 10, 23));
    const pool = createModelPool({
      store: memoryStore(c.now),
      now: c.now,
      dailyTokens: () => 10_000,
    });
    await pool.succeeded(groq20, 10_000);
    c.advance(2 * HOUR);
    expect(await pool.available([groq20])).toEqual([]);
  });

  it("counts the tokens of a run that failed", async () => {
    const c = clock();
    const pool = createModelPool({
      store: memoryStore(c.now),
      now: c.now,
      dailyTokens: () => 10_000,
    });
    await pool.failed(groq20, new Error("agent did not submit a plan"), 10_000);
    expect(await pool.available([groq20])).toEqual([]);
  });

  it("learns a model's real daily limit from the provider's 429", async () => {
    const c = clock();
    const pool = createModelPool({ store: memoryStore(c.now), now: c.now, dailyTokens: () => 0 });
    await pool.succeeded(groq120, 55_000);
    expect(await pool.available([groq120])).toEqual([groq120]);
    await pool.failed(
      groq120,
      apiError(
        429,
        "Rate limit reached on tokens per day (TPD): Limit 60000, Used 59000. Please try again in 20s.",
      ),
    );
    c.advance(MIN_COOLDOWN_MS * 2);
    expect(await pool.available([groq120])).toEqual([]);
    expect(dailyLimitOf(apiError(429, "tokens per minute (TPM): Limit 8000"))).toBeNull();
  });

  it("fails open when the store is down", async () => {
    const broken = {
      get: () => Promise.reject(new Error("down")),
      setUntil: () => Promise.reject(new Error("down")),
      add: () => Promise.reject(new Error("down")),
    };
    const pool = createModelPool({ store: broken, dailyTokens: () => 1 });
    await pool.failed(groq20, apiError(429, "try again in 1m"));
    await pool.succeeded(groq20, 5);
    expect(await pool.available([groq20])).toEqual([groq20]);
  });
});

const brokenStore: PoolStore = {
  get: () => Promise.reject(new Error("down")),
  setUntil: () => Promise.reject(new Error("down")),
  add: () => Promise.reject(new Error("down")),
};

describe("Redis outages", () => {
  it("still enforces the daily token budget when Redis is down", async () => {
    const pool = createModelPool({
      store: resilientStore(brokenStore),
      dailyTokens: () => 1_000,
    });
    expect(await pool.available([groq20])).toEqual([groq20]);
    await pool.succeeded(groq20, 1_200);
    expect(await pool.available([groq20])).toEqual([]);
  });
});

describe("withOwnerBudget", () => {
  it("hides every model from a user past their daily share, but not from others", async () => {
    const store = memoryStore();
    const pool = createModelPool({ store });
    const alice = withOwnerBudget(pool, "alice", { dailyTokens: 1_000, store });
    const bob = withOwnerBudget(pool, "bob", { dailyTokens: 1_000, store });
    await alice.succeeded(groq20, 600);
    expect(await alice.available([groq20, gemini])).toHaveLength(2);
    await alice.failed(groq20, new Error("bad output"), 500);
    expect(await alice.available([groq20, gemini])).toEqual([]);
    expect(await alice.nextAvailableIn([groq20])).toBeGreaterThan(0);
    expect(await bob.available([groq20, gemini])).toHaveLength(2);
  });

  it("is a no-op when the cap is zero", async () => {
    const store = memoryStore();
    const pool = createModelPool({ store });
    expect(withOwnerBudget(pool, "x", { dailyTokens: 0, store })).toBe(pool);
  });
});

describe("monitoring", () => {
  it("reports when a model's daily budget passes half and four fifths", async () => {
    const marks: number[] = [];
    const pool = createModelPool({
      store: memoryStore(),
      dailyTokens: () => 1_000,
      onDrain: (e) => marks.push(e.share),
    });
    await pool.succeeded(groq20, 400);
    await pool.succeeded(groq20, 200);
    await pool.succeeded(groq20, 100);
    await pool.succeeded(groq20, 150);
    await pool.succeeded(groq20, 50);
    expect(marks).toEqual([0.5, 0.8]);
  });

  it("reports once when a user reaches their daily share", async () => {
    const store = memoryStore();
    const owners: string[] = [];
    const user = withOwnerBudget(createModelPool({ store }), "alice", {
      dailyTokens: 1_000,
      store,
      onExhausted: (owner) => owners.push(owner),
    });
    await user.succeeded(groq20, 900);
    await user.succeeded(groq20, 200);
    await user.succeeded(groq20, 200);
    expect(owners).toEqual(["alice"]);
  });
});

describe("available models while the clock moves", () => {
  it("does not bench a healthy model because a millisecond passed during the lookup", async () => {
    let t = Date.UTC(2026, 11, 10, 12);
    const pool = createModelPool({ store: memoryStore(() => t), now: () => t++ });
    expect(await pool.available([groq20, groq120, gemini])).toEqual([groq20, groq120, gemini]);
  });
});
