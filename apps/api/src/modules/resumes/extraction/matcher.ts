import { sql } from "drizzle-orm";
import type { Redis } from "ioredis";
import type { Database } from "@careerpath/db";
import { normalizeAlias } from "@careerpath/data/normalize";
import { EMBEDDING_MODEL } from "@careerpath/data/embed";
import type { Reranker } from "./rerank";

export type MatchTier = "alias" | "trigram" | "vector" | "none";

export type SkillMatch = {
  skillId: number | null;
  label: string | null;
  kind: "skill" | "knowledge" | "technology" | null;
  tier: MatchTier;
  score: number;
};

export type Embedder = (texts: string[]) => Promise<number[][]>;

export type MatcherDeps = {
  db: Database;
  cache?: Redis;
  embed?: Embedder;
  trigramMin: number;
  vectorMin: number;
  rerank?: RerankOptions;
  cacheTtlSeconds?: number;
};

const NONE: SkillMatch = { skillId: null, label: null, kind: null, tier: "none", score: 0 };

const PRIORITY = sql`case a.source
  when 'label' then 7 when 'manual' then 6 when 'wikidata' then 5 when 'stackoverflow' then 4.5 when 'esco_alt' then 4
  when 'onet' then 3 when 'survey' then 2 else 1 end`;

export function matchVariants(raw: string): string[] {
  const out = new Set<string>();
  const add = (value: string | undefined) => {
    const n = value ? normalizeAlias(value) : "";
    if (n.length > 0) out.add(n);
  };
  add(raw);
  add(
    raw.replace(
      /\s*\((computer programming|programming language|software|framework|library)\)\s*$/i,
      "",
    ),
  );
  add(raw.replace(/\s+(software|programming language|language|framework|library|platform)$/i, ""));
  add(raw.replace(/\s+apis?$/i, ""));
  const paren = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (paren) {
    add(paren[1]);
    add(paren[2]);
  }
  return [...out];
}

type Row = { key: string; id: number; label: string; kind: SkillMatch["kind"]; score: number };

async function aliasTier(db: Database, keys: string[]): Promise<Map<string, SkillMatch>> {
  const pairs = keys.flatMap((key) =>
    matchVariants(key).map((variant, rank) => ({ key, variant, rank })),
  );
  if (pairs.length === 0) return new Map();
  const { rows } = await db.execute<Row>(sql`
    select distinct on (v.key) v.key, s.id, s.label, s.kind, a.confidence as score
    from json_to_recordset(${JSON.stringify(pairs)}::json) as v(key text, variant text, rank int)
    join skill_aliases a on a.alias_normalized = v.variant
    join skills s on s.id = a.skill_id and s.retired_at is null
    order by v.key, v.rank, a.confidence desc, ${PRIORITY} desc, s.id
  `);
  return new Map(
    rows.map((r) => [
      r.key,
      { skillId: r.id, label: r.label, kind: r.kind, tier: "alias", score: r.score },
    ]),
  );
}

async function trigramTier(
  db: Database,
  keys: string[],
  min: number,
): Promise<Map<string, SkillMatch>> {
  const eligible = keys.filter((k) => k.length >= 4);
  if (eligible.length === 0) return new Map();
  const { rows } = await db.execute<Row>(sql`
    select m.key, best.id, best.label, best.kind, best.score
    from json_array_elements_text(${JSON.stringify(eligible)}::json) as m(key)
    cross join lateral (
      select s.id, s.label, s.kind, similarity(a.alias_normalized, m.key) * a.confidence as score
      from skill_aliases a
      join skills s on s.id = a.skill_id and s.retired_at is null
      where a.alias_normalized % m.key
        and a.source <> 'esco_hidden'
        and similarity(a.alias_normalized, m.key) >= ${min}::real
        and position(' ' || m.key || ' ' in ' ' || a.alias_normalized || ' ') = 0
        and position(' ' || a.alias_normalized || ' ' in ' ' || m.key || ' ') = 0
      order by similarity(a.alias_normalized, m.key) desc, a.confidence desc, ${PRIORITY} desc, s.id
      limit 1
    ) best
  `);
  return new Map(
    rows.map((r) => [
      r.key,
      { skillId: r.id, label: r.label, kind: r.kind, tier: "trigram", score: r.score },
    ]),
  );
}

export type RerankOptions = { rerank: Reranker; floor: number; candidates: number };

async function vectorTier(
  db: Database,
  embed: Embedder,
  keys: string[],
  min: number,
  rerank?: RerankOptions,
): Promise<Map<string, SkillMatch>> {
  if (keys.length === 0) return new Map();
  const vectors = await embed(keys);
  const limit = rerank ? rerank.candidates : 1;
  const nearest: Row[][] = [];
  for (const [i, key] of keys.entries()) {
    const literal = `[${vectors[i]!.join(",")}]`;
    const { rows } = await db.execute<Row>(sql`
      select ${key} as key, s.id, s.label, s.kind, 1 - (s.embedding <=> ${literal}::vector) as score
      from skills s
      where s.retired_at is null and s.embedding is not null and s.embedding_model = ${EMBEDDING_MODEL}
      order by s.embedding <=> ${literal}::vector
      limit ${limit}
    `);
    nearest.push(rows);
  }

  const out = new Map<string, SkillMatch>();
  const take = (key: string, row: Row) =>
    out.set(key, {
      skillId: row.id,
      label: row.label,
      kind: row.kind,
      tier: "vector",
      score: row.score,
    });

  if (rerank) {
    const asked = keys
      .map((key, i) => ({ key, rows: nearest[i]!.filter((r) => r.score >= rerank.floor) }))
      .filter((a) => a.rows.length > 0);
    const picks =
      asked.length > 0
        ? await rerank.rerank(
            asked.map((a) => ({
              mention: a.key,
              options: a.rows.map((r) => ({ id: r.id, label: r.label })),
            })),
          )
        : [];
    if (picks) {
      asked.forEach((a, i) => {
        const row = a.rows.find((r) => r.id === picks[i]);
        if (row) take(a.key, row);
      });
      return out;
    }
  }

  for (const [i, key] of keys.entries()) {
    const row = nearest[i]![0];
    if (row && row.score >= min) take(key, row);
  }
  return out;
}

async function graphVersion(db: Database): Promise<number> {
  const { rows } = await db.execute<{ v: number | null }>(
    sql`select max(id)::int as v from graph_versions`,
  );
  return rows[0]?.v ?? 0;
}

export function createMatcher(deps: MatcherDeps) {
  const ttl = deps.cacheTtlSeconds ?? 7 * 24 * 3600;
  let version: { value: number; at: number } | undefined;

  async function currentVersion(): Promise<number> {
    if (!version || Date.now() - version.at > 60_000) {
      version = { value: await graphVersion(deps.db), at: Date.now() };
    }
    return version.value;
  }

  const cacheKey = (v: number, key: string) => `skillmatch:v${v}:${key}`;

  async function readCache(v: number, keys: string[]): Promise<Map<string, SkillMatch>> {
    if (!deps.cache || keys.length === 0) return new Map();
    try {
      const values = await deps.cache.mget(keys.map((k) => cacheKey(v, k)));
      const out = new Map<string, SkillMatch>();
      values.forEach((value, i) => {
        if (value) out.set(keys[i]!, JSON.parse(value) as SkillMatch);
      });
      return out;
    } catch {
      return new Map();
    }
  }

  async function writeCache(v: number, entries: [string, SkillMatch][]) {
    if (!deps.cache || entries.length === 0) return;
    try {
      const pipeline = deps.cache.pipeline();
      for (const [key, match] of entries)
        pipeline.set(cacheKey(v, key), JSON.stringify(match), "EX", ttl);
      await pipeline.exec();
    } catch {
      return;
    }
  }

  return async function match(mentions: string[]): Promise<Map<string, SkillMatch>> {
    const keys = [...new Set(mentions.map(normalizeAlias).filter((k) => k.length > 0))];
    const v = await currentVersion();
    const result = await readCache(v, keys);
    let pending = keys.filter((k) => !result.has(k));
    const fresh: [string, SkillMatch][] = [];

    const tiers: ((keys: string[]) => Promise<Map<string, SkillMatch>>)[] = [
      (k) => aliasTier(deps.db, k),
      (k) => trigramTier(deps.db, k, deps.trigramMin),
    ];
    if (deps.embed) {
      const embed = deps.embed;
      tiers.push((k) => vectorTier(deps.db, embed, k, deps.vectorMin, deps.rerank));
    }

    for (const tier of tiers) {
      if (pending.length === 0) break;
      const found = await tier(pending);
      for (const [key, m] of found) {
        result.set(key, m);
        fresh.push([key, m]);
      }
      pending = pending.filter((k) => !found.has(k));
    }
    for (const key of pending) {
      result.set(key, NONE);
      fresh.push([key, NONE]);
    }
    await writeCache(v, fresh);

    const byMention = new Map<string, SkillMatch>();
    for (const mention of mentions)
      byMention.set(mention, result.get(normalizeAlias(mention)) ?? NONE);
    return byMention;
  };
}

export type Matcher = ReturnType<typeof createMatcher>;
