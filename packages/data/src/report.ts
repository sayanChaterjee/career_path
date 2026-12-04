import { writeFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";

type RoleRow = {
  slug: string;
  title: string;
  family: string;
  is_entry_level: boolean;
  level: number;
  essential: number;
  optional: number;
  top: { label: string; importance: number; sources: string[] }[] | null;
  moves: { to: string; strength: number; sources: string[] }[] | null;
};

export async function writeReport(db: Database, path: string): Promise<void> {
  const latest = (
    await db.execute<{ id: number; finished_at: string; sources: Record<string, { version: string }> }>(
      sql`select id, finished_at, sources from data_imports where status = 'succeeded' order by id desc limit 1`,
    )
  ).rows[0];

  const { rows } = await db.execute<RoleRow>(sql`
    select r.slug, r.title, r.family, r.is_entry_level, r.level,
      (select count(*)::int from role_skills rs where rs.role_id = r.id and rs.relation = 'essential') as essential,
      (select count(*)::int from role_skills rs where rs.role_id = r.id and rs.relation = 'optional') as optional,
      (select json_agg(x) from (
        select s.label, rs.importance, rs.sources from role_skills rs join skills s on s.id = rs.skill_id
        where rs.role_id = r.id and rs.relation = 'essential'
        order by rs.importance desc, s.label limit 12) x) as top,
      (select json_agg(y) from (
        select r2.title as "to", t.strength, t.sources from role_transitions t join roles r2 on r2.id = t.to_role_id
        where t.from_role_id = r.id order by t.strength desc, r2.title) y) as moves
    from roles r where r.retired_at is null
    order by r.family, r.level, r.title
  `);

  const versions = latest
    ? Object.entries(latest.sources)
        .map(([k, v]) => `${k} ${v.version}`)
        .join(", ")
    : "unknown";

  const lines = [
    "# Taxonomy review",
    "",
    `Generated from import #${latest?.id ?? "?"} (${versions}). Regenerate with \`npm run data:report\`.`,
    "",
    "For each role: the 12 most important essential skills, and every career move out of it.",
    "Sources: `esco` occupation links, `onet` hot technologies, `survey` share of Stack Overflow respondents",
    "in that role using it, `manual` seed file. Moves: `manual`, `onet_related`, `shared_occupation`,",
    "`esco_broader`.",
    "",
  ];

  let family = "";
  for (const r of rows) {
    if (r.family !== family) {
      family = r.family;
      lines.push(`## ${family.replace("_", " & ")}`, "");
    }
    lines.push(`### ${r.title}${r.is_entry_level ? " (entry level)" : ""}`, "");
    lines.push(`\`${r.slug}\` · level ${r.level} · ${r.essential} essential, ${r.optional} optional skills`, "");
    lines.push("| Essential skill | Importance | Sources |", "| --- | --- | --- |");
    for (const s of r.top ?? []) lines.push(`| ${s.label} | ${s.importance.toFixed(2)} | ${s.sources.join(", ")} |`);
    lines.push("");
    if (r.moves?.length) {
      lines.push(
        "Moves to: " +
          r.moves.map((m) => `${m.to} (${m.strength.toFixed(2)}${m.sources.includes("manual") ? ", manual" : ""})`).join(" · "),
        "",
      );
    } else {
      lines.push("Moves to: none", "");
    }
  }

  await writeFile(path, lines.join("\n"));
}
