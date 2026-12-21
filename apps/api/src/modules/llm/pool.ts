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
  onDrain?: (event: { model: string; share: number; used: number; budget: number }) => void;
};

export type ModelPool = {
  available(models: LlmCandidate[]): Promise<LlmCandidate[]>;
  failed(model: LlmCandidate, err: unknown, tokens?: number): Promise<void>;
  succeeded(model: LlmCandidate, tokens: number): Promise<void>;
  nextAvailableIn(models: LlmCandidate[]): Promise<number>;
};

export const MIN_COOLDOWN_MS = 15_000;
export const MAX_COOLDOWN_MS = 24 * 3_600_000;
export const OUTAGE_COOLDOWN_MS = 30_000;
export const LEARNED_LIMIT_SHARE = 0.9;
export const DRAIN_MARKS = [0.5, 0.8];

const HOUR = 3_600_000;
const WINDOW_HOURS = 24;
const id = (m: LlmCandidate) => `${m.provider}:${m.model}`;
const hourOf = (ms: number) => Math.floor(ms / HOUR);

export function cooldownFor(err: unknown): number {
  if (isTooLarge(err)) return 0;
  if (providerError(err)?.statusCode === 429) {
    const wait = rateLimitWait(err) ?? 60_000;
    return Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, wait));
  }
  return isUnavailable(err) ? OUTAGE_COOLDOWN_MS : 0;
}

export function dailyLimitOf(err: unknown): number | null {
  const e = providerError(err);
  if (!e || e.statusCode !== 429) return null;
  const m = /tokens per day \(TPD\):\s*Limit (\d+)/i.exec(`${e.message} ${e.responseBody ?? ""}`);
  return m ? Number(m[1]) : null;
}

export function releaseAt(hourly: number[], firstHour: number, budget: number): number {
  let used = hourly.reduce((a, b) => a + b, 0);
  for (let i = 0; i < hourly.length && used >= budget; i++) {
    used -= hourly[i]!;
    if (used < budget) return (firstHour + i + 1 + WINDOW_HOURS) * HOUR;
  }
  return used >= budget ? (firstHour + hourly.length + WINDOW_HOURS) * HOUR : 0;
}

export function createModelPool({
  store,
  dailyTokens = () => 0,
  now = Date.now,
  onEvent,
  onDrain,
}: PoolOptions): ModelPool {
  const coolKey = (m: LlmCandidate) => `llm:cool:${id(m)}`;
  const limitKey = (m: LlmCandidate) => `llm:limit:${id(m)}`;
  const usedKey = (m: LlmCandidate, hour: number) => `llm:used:${id(m)}:${hour}`;
  const per = WINDOW_HOURS + 2;

  const budgetOf = (m: LlmCandidate, learned: number) => {
    const configured = dailyTokens(m);
    const fromProvider = learned > 0 ? Math.floor(learned * LEARNED_LIMIT_SHARE) : 0;
    if (configured > 0 && fromProvider > 0) return Math.min(configured, fromProvider);
    return configured || fromProvider;
  };

  async function readyAt(models: LlmCandidate[]): Promise<number[]> {
    const t = now();
    const first = hourOf(t) - WINDOW_HOURS + 1;
    const hours = Array.from({ length: WINDOW_HOURS }, (_, i) => first + i);
    let values: (string | null)[];
    try {
      values = await store.get(
        models.flatMap((m) => [coolKey(m), limitKey(m), ...hours.map((h) => usedKey(m, h))]),
      );
    } catch {
      return models.map(() => t);
    }
    return models.map((m, i) => {
      const row = values.slice(i * per, (i + 1) * per);
      const cooling = Number(row[0] ?? 0);
      const budget = budgetOf(m, Number(row[1] ?? 0));
      const hourly = row.slice(2).map((v) => Number(v ?? 0));
      const exhausted = budget > 0 ? releaseAt(hourly, first, budget) : 0;
      return Math.max(t, cooling, exhausted);
    });
  }

  async function usage(model: LlmCandidate) {
    const first = hourOf(now()) - WINDOW_HOURS + 1;
    const keys = Array.from({ length: WINDOW_HOURS }, (_, i) => usedKey(model, first + i));
    const values = await store.get([limitKey(model), ...keys]).catch(() => [] as (string | null)[]);
    const budget = budgetOf(model, Number(values[0] ?? 0));
    const used = values.slice(1).reduce((sum, v) => sum + Number(v ?? 0), 0);
    return { used, budget };
  }

  async function spend(model: LlmCandidate, tokens: number) {
    if (tokens <= 0) return;
    const before = await readyAt([model]);
    await store
      .add(usedKey(model, hourOf(now())), tokens, (WINDOW_HOURS + 2) * 3_600)
      .catch(() => 0);
    if (onDrain) {
      const { used, budget } = await usage(model);
      if (budget > 0) {
        const crossed = DRAIN_MARKS.filter(
          (mark) => used >= budget * mark && used - tokens < budget * mark,
        );
        if (crossed.length)
          onDrain({ model: id(model), share: Math.max(...crossed), used, budget });
      }
    }
    const after = await readyAt([model]);
    if (after[0]! > now() && before[0]! <= now())
      onEvent?.({ model: id(model), state: "exhausted", untilMs: after[0]! });
  }

  return {
    async available(models) {
      const ready = await readyAt(models);
      const t = now();
      return models.filter((_, i) => ready[i]! <= t);
    },

    async failed(model, err, tokens = 0) {
      await spend(model, tokens);
      const limit = dailyLimitOf(err);
      if (limit)
        await store.setUntil(limitKey(model), String(limit), 7 * 86_400_000).catch(() => undefined);
      const ms = cooldownFor(err);
      if (ms <= 0) return;
      const until = now() + ms;
      await store.setUntil(coolKey(model), String(until), ms).catch(() => undefined);
      onEvent?.({ model: id(model), state: "cooling", untilMs: until });
    },

    async succeeded(model, tokens) {
      await spend(model, tokens);
    },

    async nextAvailableIn(models) {
      if (models.length === 0) return 0;
      const ready = await readyAt(models);
      return Math.max(0, Math.min(...ready) - now());
    },
  };
}

export function resilientStore(primary: PoolStore, backup: PoolStore = memoryStore()): PoolStore {
  return {
    get: (keys) => primary.get(keys).catch(() => backup.get(keys)),
    setUntil: async (key, value, ms) => {
      await backup.setUntil(key, value, ms);
      await primary.setUntil(key, value, ms).catch(() => undefined);
    },
    add: async (key, amount, ttlSeconds) => {
      const local = await backup.add(key, amount, ttlSeconds);
      return primary.add(key, amount, ttlSeconds).catch(() => local);
    },
  };
}

const DAY_MS = 86_400_000;

export type OwnerBudget = {
  dailyTokens: number;
  store: PoolStore;
  now?: () => number;
  onExhausted?: (owner: string, spent: number) => void;
};

export function withOwnerBudget(
  pool: ModelPool,
  owner: string,
  { dailyTokens, store, now = Date.now, onExhausted }: OwnerBudget,
): ModelPool {
  if (dailyTokens <= 0) return pool;
  const key = () => `llm:owner:${owner}:${Math.floor(now() / DAY_MS)}`;
  const spent = async () => Number((await store.get([key()]))[0] ?? 0);
  const spend = async (tokens: number) => {
    if (tokens <= 0) return;
    const total = await store.add(key(), tokens, 2 * 86_400).catch(() => 0);
    if (total >= dailyTokens && total - tokens < dailyTokens) onExhausted?.(owner, total);
  };
  return {
    async available(models) {
      return (await spent()) >= dailyTokens ? [] : pool.available(models);
    },
    async failed(model, err, tokens = 0) {
      await spend(tokens);
      await pool.failed(model, err, tokens);
    },
    async succeeded(model, tokens) {
      await spend(tokens);
      await pool.succeeded(model, tokens);
    },
    async nextAvailableIn(models) {
      if ((await spent()) >= dailyTokens) return DAY_MS - (now() % DAY_MS);
      return pool.nextAvailableIn(models);
    },
  };
}
