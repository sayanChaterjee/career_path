import { sql } from "drizzle-orm";
import pg from "pg";
import { createDb, runMigrations, type DbHandle } from "@careerpath/db";
import { EMBEDDING_MODEL } from "@careerpath/data/embed";

const base = process.env.TEST_DATABASE_URL;

export const hasTestDb = !!base && new URL(base).pathname.replace("/", "").endsWith("_test");

if (!hasTestDb && process.env.CI) {
  throw new Error("CI must run the integration tests: set TEST_DATABASE_URL to a *_test database");
}

export async function apiTestDb(): Promise<DbHandle> {
  const url = new URL(base!);
  const name = url.pathname.replace("/", "").replace(/_test$/, "_api_test");
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try {
    const exists = await admin.query("select 1 from pg_database where datname = $1", [name]);
    if (exists.rowCount === 0) await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }
  url.pathname = `/${name}`;
  const handle = createDb(url.toString(), { max: 4 });
  await runMigrations(handle.db);
  await handle.db.execute(
    sql`truncate users, resumes, role_transitions, role_skills, skill_aliases, roles, skills, graph_versions restart identity cascade`,
  );
  return handle;
}

export type SeedSkill = {
  label: string;
  kind?: "skill" | "knowledge" | "technology";
  aliases?: [string, number][];
  embedding?: number[];
  embeddingModel?: string;
};

export async function seedSkills(
  handle: DbHandle,
  skills: SeedSkill[],
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const [i, s] of skills.entries()) {
    const embedding = s.embedding ? `[${s.embedding.join(",")}]` : null;
    const { rows } = await handle.pool.query<{ id: number }>(
      `insert into skills (source_key, label, kind, is_digital, embedding, embedding_model) values ($1, $2, $3, true, $4::vector, $5) returning id`,
      [
        `test:${i}`,
        s.label,
        s.kind ?? "technology",
        embedding,
        embedding ? (s.embeddingModel ?? EMBEDDING_MODEL) : null,
      ],
    );
    const id = rows[0]!.id;
    ids.set(s.label, id);
    const aliases: [string, number, string][] = [
      [s.label, 1, "label"],
      ...(s.aliases ?? []).map(([a, c]) => [a, c, "wikidata"] as [string, number, string]),
    ];
    for (const [alias, confidence, source] of aliases) {
      await handle.pool.query(
        `insert into skill_aliases (skill_id, alias, alias_normalized, source, confidence) values ($1, $2, lower($2), $3, $4)`,
        [id, alias, source, confidence],
      );
    }
  }
  await handle.pool.query(`insert into graph_versions (edge_count) values (0)`);
  return ids;
}

export function unitVector(
  index: number,
  dims = 384,
  tilt?: { index: number; weight: number },
): number[] {
  const v = new Array<number>(dims).fill(0);
  v[index] = 1;
  if (tilt) v[tilt.index] = tilt.weight;
  const norm = Math.sqrt(v.reduce((n, x) => n + x * x, 0));
  return v.map((x) => x / norm);
}
