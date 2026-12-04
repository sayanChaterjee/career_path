import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";
import { nameVariants } from "./lib/normalize";

export type ResolvedSkill = {
  id: number;
  label: string;
  kind: string;
  alias: string;
  source: string;
  confidence: number;
};

const priority = sql`case a.source
  when 'label' then 7 when 'manual' then 6 when 'wikidata' then 5 when 'stackoverflow' then 4.5 when 'esco_alt' then 4
  when 'onet' then 3 when 'survey' then 2 else 1 end`;

export async function resolveSkill(db: Database, name: string): Promise<ResolvedSkill | undefined> {
  for (const variant of nameVariants(name)) {
    const { rows } = await db.execute<ResolvedSkill>(sql`
      select s.id, s.label, s.kind, a.alias, a.source, a.confidence
      from skill_aliases a
      join skills s on s.id = a.skill_id
      where a.alias_normalized = ${variant} and s.retired_at is null
      order by a.confidence desc, ${priority} desc, s.id
      limit 1
    `);
    if (rows[0]) return rows[0];
  }
  return undefined;
}
