import type { Redis } from "ioredis";
import type { LlmCandidate } from "../resumes/extraction/llm";
import { isTooLarge, isUnavailable, providerError, rateLimitWait } from "./errors";

export type PoolStore = {
  get(keys: string[]): Promise<(string | null)[]>;
  setUntil(key: string, value: string, ms: number): Promise<void>;
  add(key: string, amount: number, ttlSeconds: number): Promise<number>;
};

export function redisStore(redis: Redis): PoolStore {
  return {
    get: (keys) => (keys.length ? redis.mget(...keys) : Promise.resolve([])),
    setUntil: async (key, value, ms) => {
      await redis.set(key, value, "PX", Math.max(1, Math.round(ms)));
    },
    add: async (key, amount, ttlSeconds) => {
      const result = await redis
        .multi()
        .incrby(key, Math.round(amount))
        .expire(key, ttlSeconds, "NX")
        .exec();
      return Number(result?.[0]?.[1] ?? 0);
    },
  };
}

export function memoryStore(now: () => number = Date.now): PoolStore {
  const data = new Map<string, { value: string; until: number }>();
  const read = (key: string) => {
    const entry = data.get(key);
    if (!entry || entry.until <= now()) return null;
    return entry.value;
  };
  return {
    get: async (keys) => keys.map(read),
    setUntil: async (key, value, ms) => {
      data.set(key, { value, until: now() + ms });
    },
    add: async (key, amount, ttlSeconds) => {
      const current = Number(read(key) ?? 0) + amount;
      const until = data.get(key)?.until ?? now() + ttlSeconds * 1000;
      data.set(key, { value: String(current), until });
      return current;
    },
  };
}

export type PoolOptions = {
  store: PoolStore;
  dailyTokens?: (model: LlmCandidate) => number;
  now?: () => number;
  onEvent?: (event: { model: string; state: "cooling" | "exhausted"; untilMs: number }) => void;
};

export type ModelPool = {
  available(models: LlmCandidate[]): Promise<LlmCandidate[]>;
  failed(model: LlmCandidate, err: unknown): Promise<void>;
  succeeded(model: LlmCandidate, tokens: number): Promise<void>;
  nextAvailableIn(models: LlmCandidate[]): Promise<number>;
};

export const MIN_COOLDOWN_MS = 15_000;
export const MAX_COOLDOWN_MS = 24 * 3_600_000;
export const OUTAGE_COOLDOWN_MS = 30_000;

const id = (m: LlmCandidate) => `${m.provider}:${m.model}`;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const nextMidnight = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

export function cooldownFor(err: unknown): number {
  if (isTooLarge(err)) return 0;
  if (providerError(err)?.statusCode === 429) {
    const wait = rateLimitWait(err) ?? 60_000;
    return Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, wait));
  }
  return isUnavailable(err) ? OUTAGE_COOLDOWN_MS : 0;
}

export function createModelPool({
  store,
  dailyTokens = () => 0,
  now = Date.now,
  onEvent,
}: PoolOptions): ModelPool {
  const coolKey = (m: LlmCandidate) => `llm:cool:${id(m)}`;
  const usedKey = (m: LlmCandidate, at: number) => `llm:used:${id(m)}:${day(at)}`;

  async function readyAt(models: LlmCandidate[]): Promise<number[]> {
    const t = now();
    let values: (string | null)[];
    try {
      values = await store.get(models.flatMap((m) => [coolKey(m), usedKey(m, t)]));
    } catch {
      return models.map(() => t);
    }
    return models.map((m, i) => {
      const cooling = Number(values[2 * i] ?? 0);
      const used = Number(values[2 * i + 1] ?? 0);
      const budget = dailyTokens(m);
      const exhausted = budget > 0 && used >= budget ? nextMidnight(t) : 0;
      return Math.max(t, cooling, exhausted);
    });
  }

  return {
    async available(models) {
      const t = now();
      const ready = await readyAt(models);
      return models.filter((_, i) => ready[i]! <= t);
    },

    async failed(model, err) {
      const ms = cooldownFor(err);
      if (ms <= 0) return;
      const until = now() + ms;
      await store.setUntil(coolKey(model), String(until), ms).catch(() => undefined);
      onEvent?.({ model: id(model), state: "cooling", untilMs: until });
    },

    async succeeded(model, tokens) {
      const budget = dailyTokens(model);
      if (budget <= 0 || tokens <= 0) return;
      const used = await store.add(usedKey(model, now()), tokens, 2 * 86_400).catch(() => 0);
      if (used >= budget && used - tokens < budget)
        onEvent?.({ model: id(model), state: "exhausted", untilMs: nextMidnight(now()) });
    },

    async nextAvailableIn(models) {
      if (models.length === 0) return 0;
      const ready = await readyAt(models);
      return Math.max(0, Math.min(...ready) - now());
    },
  };
}
