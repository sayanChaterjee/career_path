import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";
import { readCsv } from "./lib/csv";
import { exists } from "./lib/files";
import { CROSSWALK } from "./sources/catalog";
import { resolveSkill } from "./resolve";
import { skillMerges } from "./seed/merges";

const MIN_SCORED_ESSENTIALS = 4;

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
  level: "error" | "warning";
}

export interface VerifyOptions {
  full?: boolean;
  raw?: string;
}

const count = async (db: Database, query: ReturnType<typeof sql>) =>
  Number((await db.execute<{ n: number }>(query)).rows[0]?.n ?? 0);

export async function verify(
  db: Database,
  { full = true, raw }: VerifyOptions = {},
): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string, level: Check["level"] = "error") =>
    checks.push({ name, ok, detail, level });

  const latest = (
    await db.execute<{ status: string }>(
      sql`select status from data_imports order by id desc limit 1`,
    )
  ).rows[0];
  add(
    "latest import succeeded",
    latest?.status === "succeeded",
    `status=${latest?.status ?? "none"}`,
  );

  const activeSkills = await count(
    db,
    sql`select count(*)::int as n from skills where retired_at is null`,
  );
  const activeRoles = await count(
    db,
    sql`select count(*)::int as n from roles where retired_at is null`,
  );
  const aliasCount = await count(db, sql`select count(*)::int as n from skill_aliases`);
  if (full) {
    add(
      "skill count",
      activeSkills >= 15000 && activeSkills <= 25000,
      `${activeSkills} active skills`,
    );
    add("role count", activeRoles >= 40 && activeRoles <= 60, `${activeRoles} active roles`);
    add("alias count", aliasCount >= 40000, `${aliasCount} aliases`);
  } else {
    add("skills present", activeSkills > 0, `${activeSkills} active skills`);
    add("roles present", activeRoles > 0, `${activeRoles} active roles`);
  }

  const orphanRefs = await count(
    db,
    sql`select count(*)::int as n from role_skills rs join skills s on s.id = rs.skill_id where s.retired_at is not null`,
  );
  add("no role skill points to a retired skill", orphanRefs === 0, `${orphanRefs} references`);

  const mergedKeys = sql.join(
    skillMerges.map((m) => sql`${m.from}`),
    sql`, `,
  );
  const mergedActive = await count(
    db,
    sql`select count(*)::int as n from skills where retired_at is null and source_key in (${mergedKeys})`,
  );
  add("merged duplicates stay retired", mergedActive === 0, `${mergedActive} active`);
  const mergedRefs = await count(
    db,
    sql`select count(*)::int as n from resume_skills r join skills s on s.id = r.skill_id where s.source_key in (${mergedKeys})`,
  );
  add("no resume skill points to a merged duplicate", mergedRefs === 0, `${mergedRefs} references`);

  const minEssential = full ? 8 : 1;
  const weak = (
    await db.execute<{ slug: string; n: number }>(sql`
      select r.slug, count(rs.skill_id) filter (where rs.relation = 'essential')::int as n
      from roles r left join role_skills rs on rs.role_id = r.id
      where r.retired_at is null
      group by r.slug
      having count(rs.skill_id) filter (where rs.relation = 'essential') < ${minEssential}
      order by r.slug
    `)
  ).rows;
  add(
    `every role has at least ${minEssential} essential skills`,
    weak.length === 0,
    weak.length ? weak.map((w) => `${w.slug}=${w.n}`).join(", ") : "all roles pass",
  );

  const expectations: [string, string, string?][] = [
    ["postgres", "PostgreSQL"],
    ["k8s", "Kubernetes"],
    ["js", "JavaScript"],
    ["tensorflow", "TensorFlow", "technology"],
    ...(full
      ? ([
          ["grafana", "Grafana", "technology"],
          ["github actions", "GitHub Actions", "technology"],
          ["jmeter", "Apache JMeter", "technology"],
          ["redux", "Redux", "technology"],
          ["retrofit", "Retrofit2", "technology"],
        ] as [string, string, string][])
      : []),
  ];
  for (const [input, expected, kind] of expectations) {
    const hit = await resolveSkill(db, input);
    const ok = !!hit && hit.label === expected && (!kind || hit.kind === kind);
    add(
      `"${input}" resolves to ${expected}`,
      ok,
      hit ? `${hit.label} (${hit.kind}, via ${hit.source})` : "no match",
    );
  }

  const backendEssential = (
    await db.execute<{ label: string }>(sql`
      select s.label from role_skills rs
      join roles r on r.id = rs.role_id join skills s on s.id = rs.skill_id
      where r.slug = 'backend-developer' and rs.relation = 'essential'
    `)
  ).rows.map((r) => r.label);
  const mustHave = full ? ["SQL", "PostgreSQL", "Docker", "REST"] : ["SQL"];
  const missing = mustHave.filter((m) => !backendEssential.includes(m));
  add(
    "backend developer essentials are realistic",
    missing.length === 0,
    missing.length ? `missing ${missing.join(", ")}` : `${backendEssential.length} essentials`,
  );

  if (full) {
    const noisy = backendEssential.filter((l) =>
      /photoshop|excel|powerpoint|technical drawing/i.test(l),
    );
    add(
      "backend developer essentials exclude office/drawing noise",
      noisy.length === 0,
      noisy.join(", ") || "clean",
    );
  }

  const thin = (
    await db.execute<{ slug: string; n: number }>(sql`
      select r.slug, count(rs.skill_id)::int as n
      from roles r
      left join role_skills rs on rs.role_id = r.id and rs.relation = 'essential'
        and not (rs.sources = '{esco}' and exists (
          select 1 from skills s where s.id = rs.skill_id and (s.kind = 'skill'
            or (s.kind = 'knowledge' and s.wikidata_id is null and s.stackoverflow_tag is null))))
      where r.retired_at is null
      group by r.slug
      having count(rs.skill_id) < ${MIN_SCORED_ESSENTIALS}
      order by r.slug
    `)
  ).rows;
  add(
    `every role has at least ${MIN_SCORED_ESSENTIALS} scored essential skills`,
    thin.length === 0,
    thin.length ? `thin: ${thin.map((t) => `${t.slug} (${t.n})`).join(", ")}` : "all roles",
    full ? "error" : "warning",
  );

  const unreachable = (
    await db.execute<{ slug: string }>(sql`
      with recursive reach(role_id, depth) as (
        select id, 0 from roles where is_entry_level and retired_at is null
        union
        select t.to_role_id, reach.depth + 1
        from reach join role_transitions t on t.from_role_id = reach.role_id
        where reach.depth < 4
      )
      select r.slug from roles r
      where r.retired_at is null and not r.is_entry_level
        and r.id not in (select role_id from reach)
      order by r.slug
    `)
  ).rows.map((r) => r.slug);
  add(
    "every role is reachable from an entry-level role within 4 moves",
    unreachable.length === 0,
    unreachable.length ? `unreachable: ${unreachable.join(", ")}` : "all reachable",
    full ? "error" : "warning",
  );

  if (full) {
    const grouped = (
      await db.execute<{ label: string; grp: string | null }>(sql`
        select s.label, s.substitution_group as grp from skills s
        where s.retired_at is null and s.label in ('Python (computer programming)', 'PostgreSQL', 'Amazon Web Services', 'React')
        order by s.label
      `)
    ).rows;
    const expectedGroups: Record<string, string> = {
      "Amazon Web Services": "cloud_provider",
      PostgreSQL: "relational_database",
      "Python (computer programming)": "general_purpose_language",
      React: "frontend_framework",
    };
    const wrong = Object.entries(expectedGroups).filter(
      ([label, grp]) => !grouped.some((g) => g.label === label && g.grp === grp),
    );
    add(
      "substitution groups are applied",
      wrong.length === 0,
      wrong.length
        ? `wrong: ${wrong.map(([l]) => l).join(", ")}`
        : "Python, PostgreSQL, AWS, React",
    );

    const pythonBroader = await count(
      db,
      sql`select count(*)::int as n from skill_broader sb
        join skills n on n.id = sb.skill_id join skills b on b.id = sb.broader_id
        where n.label = 'Python (computer programming)' and b.label = 'computer programming'`,
    );
    const broaderTotal = await count(db, sql`select count(*)::int as n from skill_broader`);
    add(
      "ESCO skill hierarchy is loaded",
      pythonBroader === 1 && broaderTotal >= 3000,
      `${broaderTotal} links; Python → computer programming ${pythonBroader === 1 ? "present" : "missing"}`,
    );
  }

  if (full) {
    const sqlFromPostgres = await count(
      db,
      sql`select count(*)::int as n from skill_broader sb
        join skills n on n.id = sb.skill_id join skills b on b.id = sb.broader_id
        where n.label = 'PostgreSQL' and b.label = 'SQL'`,
    );
    add(
      "substitution groups add implied skills",
      sqlFromPostgres === 1,
      sqlFromPostgres === 1 ? "PostgreSQL → SQL present" : "PostgreSQL → SQL missing",
    );
  }

  const titleStats = (
    await db.execute<{ roles: number; without: number; titles: number; unembedded: number }>(sql`
      select count(distinct r.id)::int as roles,
             count(distinct r.id) filter (where t.id is null)::int as without,
             count(t.id)::int as titles,
             count(t.id) filter (where t.embedding is null)::int as unembedded
      from roles r left join role_titles t on t.role_id = r.id
      where r.retired_at is null
    `)
  ).rows[0]!;
  add(
    "every role has job titles",
    titleStats.without === 0,
    `${titleStats.titles} titles; ${titleStats.without} roles without`,
  );
  add(
    "every role title has an embedding",
    titleStats.unembedded === 0,
    `${titleStats.titles - titleStats.unembedded}/${titleStats.titles} embedded (run data:embed)`,
    "warning",
  );

  const selfLoops = await count(
    db,
    sql`select count(*)::int as n from role_transitions where from_role_id = to_role_id`,
  );
  add("no self-loop transitions", selfLoops === 0, `${selfLoops} self-loops`);

  const embedded = await count(
    db,
    sql`select count(*)::int as n from skills where retired_at is null and embedding is not null and embedded_text = label`,
  );
  add(
    "every active skill has a current embedding",
    embedded === activeSkills,
    `${embedded}/${activeSkills} embedded (run data:embed)`,
    "warning",
  );

  if (full && raw) checks.push(await crosswalkCheck(db, raw));
  return checks;
}

async function crosswalkCheck(db: Database, raw: string): Promise<Check> {
  const path = CROSSWALK.path(raw);
  const name = "role mappings agree with the ESCO-O*NET crosswalk";
  if (!(await exists(path)))
    return { name, ok: false, detail: "crosswalk not downloaded", level: "warning" };

  const pairs = new Set<string>();
  const covered = new Set<string>();
  for await (const r of readCsv(path, { fromLine: 17 })) {
    const values = Object.values(r);
    const soc = values.find((v) => /^\d{2}-\d{4}\.\d{2}$/.test(v ?? ""));
    const uri = values.find((v) => v?.startsWith("http://data.europa.eu/esco/occupation/"));
    if (soc && uri) {
      pairs.add(`${uri}|${soc}`);
      covered.add(uri);
    }
  }
  if (pairs.size === 0)
    return { name, ok: false, detail: "could not parse crosswalk", level: "warning" };

  const rows = (
    await db.execute<{ slug: string; esco: string[]; onet: string[] }>(
      sql`select slug, esco_occupation_uris as esco, onet_soc_codes as onet from roles where retired_at is null`,
    )
  ).rows;
  const agree = rows.filter((r) => r.esco.some((u) => r.onet.some((c) => pairs.has(`${u}|${c}`))));
  const uncovered = rows.filter((r) => !agree.includes(r) && !r.esco.some((u) => covered.has(u)));
  const disagree = rows.filter((r) => !agree.includes(r) && !uncovered.includes(r));
  const parts = [`${agree.length}/${rows.length} agree`];
  if (uncovered.length) parts.push(`${uncovered.length} not in crosswalk`);
  if (disagree.length) parts.push(`differ: ${disagree.map((d) => d.slug).join(", ")}`);
  return { name, ok: disagree.length === 0, detail: parts.join("; "), level: "warning" };
}
