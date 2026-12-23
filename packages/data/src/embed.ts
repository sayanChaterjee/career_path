import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";
import { chunk } from "./lib/files";

const MODELS = {
  "Xenova/all-MiniLM-L6-v2": { pooling: "mean", prefix: "" },
  "Xenova/bge-small-en-v1.5": { pooling: "cls", prefix: "" },
  "Xenova/e5-small-v2": { pooling: "mean", prefix: "query: " },
  "Xenova/gte-small": { pooling: "mean", prefix: "" },
} as const;

type ModelName = keyof typeof MODELS;

function modelName(): ModelName {
  const name = process.env.EMBEDDING_MODEL ?? "Xenova/gte-small";
  if (!(name in MODELS)) throw new Error(`unknown EMBEDDING_MODEL ${name}`);
  return name as ModelName;
}

export const EMBEDDING_MODEL = modelName();
export const EMBEDDING_DIMENSIONS = 384;

let extractor: Promise<FeatureExtractionPipeline> | undefined;

export function getExtractor(raw: string): Promise<FeatureExtractionPipeline> {
  env.cacheDir = join(raw, "models");
  extractor ??= pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  return extractor;
}

const EMBED_BATCH = 16;

export async function embedTexts(raw: string, texts: string[]): Promise<number[][]> {
  const extract = await getExtractor(raw);
  const { pooling, prefix } = MODELS[EMBEDDING_MODEL];
  const out: number[][] = [];
  for (const batch of chunk(texts, EMBED_BATCH)) {
    const output = await extract(
      batch.map((t) => prefix + t),
      { pooling, normalize: true },
    );
    out.push(...(output.tolist() as number[][]));
  }
  return out;
}

export async function embedSkills(
  db: Database,
  raw: string,
  { batchSize = 128, log = console.log }: { batchSize?: number; log?: (m: string) => void } = {},
) {
  const pending = await db.execute<{ id: number; label: string }>(sql`
    select id, label from skills
    where retired_at is null
      and (embedding is null or embedding_model is distinct from ${EMBEDDING_MODEL} or embedded_text is distinct from label)
    order by id
  `);
  const rows = pending.rows;
  log(`${rows.length} skills need embeddings`);

  let done = 0;
  for (const batch of chunk(rows, batchSize)) {
    const vectors = await embedTexts(
      raw,
      batch.map((r) => r.label),
    );
    const values = sql.join(
      batch.map(
        (r, i) => sql`(${r.id}::int, ${`[${vectors[i]!.join(",")}]`}::vector, ${r.label}::text)`,
      ),
      sql`, `,
    );
    await db.execute(sql`
      update skills as s
      set embedding = v.embedding, embedding_model = ${EMBEDDING_MODEL}, embedded_text = v.label
      from (values ${values}) as v(id, embedding, label)
      where s.id = v.id
    `);
    done += batch.length;
    if (done % 2048 < batchSize || done === rows.length) log(`embedded ${done}/${rows.length}`);
  }
  return { embedded: rows.length };
}

export async function embedRoleTitles(
  db: Database,
  raw: string,
  { batchSize = 128, log = console.log }: { batchSize?: number; log?: (m: string) => void } = {},
) {
  const pending = await db.execute<{ id: number; title: string }>(sql`
    select id, title from role_titles
    where embedding is null or embedding_model is distinct from ${EMBEDDING_MODEL}
    order by id
  `);
  const rows = pending.rows;
  log(`${rows.length} role titles need embeddings`);
  for (const batch of chunk(rows, batchSize)) {
    const vectors = await embedTexts(
      raw,
      batch.map((r) => r.title),
    );
    const values = sql.join(
      batch.map((r, i) => sql`(${r.id}::int, ${`[${vectors[i]!.join(",")}]`}::vector)`),
      sql`, `,
    );
    await db.execute(sql`
      update role_titles as t
      set embedding = v.embedding, embedding_model = ${EMBEDDING_MODEL}
      from (values ${values}) as v(id, embedding)
      where t.id = v.id
    `);
  }
  return { embedded: rows.length };
}
