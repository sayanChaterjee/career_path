import { and, eq, isNull, sql } from "drizzle-orm";
import { schema, type Database } from "@careerpath/db";
import { chunk } from "../lib/files";
import type { BuiltTaxonomy } from "./build";

const {
  skills,
  skillAliases,
  skillBroader,
  roles,
  roleTitles,
  roleSkills,
  roleTransitions,
  graphVersions,
} = schema;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const BATCH = 1000;

async function upsertSkills(tx: Tx, built: BuiltTaxonomy): Promise<Map<string, number>> {
  await tx
    .update(skills)
    .set({ wikidataId: null })
    .where(sql`${skills.wikidataId} is not null`);

  const ids = new Map<string, number>();
  for (const batch of chunk(built.skills, BATCH)) {
    const rows = await tx
      .insert(skills)
      .values(batch)
      .onConflictDoUpdate({
        target: skills.sourceKey,
        set: {
          label: sql`excluded.label`,
          kind: sql`excluded.kind`,
          description: sql`excluded.description`,
          escoUri: sql`excluded.esco_uri`,
          wikidataId: sql`excluded.wikidata_id`,
          stackoverflowTag: sql`excluded.stackoverflow_tag`,
          reuseLevel: sql`excluded.reuse_level`,
          isDigital: sql`excluded.is_digital`,
          substitutionGroup: sql`excluded.substitution_group`,
          retiredAt: sql`null`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: skills.id, sourceKey: skills.sourceKey });
    for (const r of rows) ids.set(r.sourceKey, r.id);
  }

  const retired = await tx
    .update(skills)
    .set({ retiredAt: sql`now()` })
    .where(and(isNull(skills.retiredAt), sql`${skills.updatedAt} < now()`))
    .returning({ id: skills.id });
  built.stats.skills_retired = retired.length;
  return ids;
}

async function upsertRoles(tx: Tx, built: BuiltTaxonomy): Promise<Map<string, number>> {
  const rows = await tx
    .insert(roles)
    .values(built.roles.map(({ titles: _titles, ...r }) => r))
    .onConflictDoUpdate({
      target: roles.slug,
      set: {
        title: sql`excluded.title`,
        family: sql`excluded.family`,
        description: sql`excluded.description`,
        isEntryLevel: sql`excluded.is_entry_level`,
        level: sql`excluded.level`,
        escoOccupationUris: sql`excluded.esco_occupation_uris`,
        onetSocCodes: sql`excluded.onet_soc_codes`,
        surveyRoles: sql`excluded.survey_roles`,
        retiredAt: sql`null`,
        updatedAt: sql`now()`,
      },
    })
    .returning({ id: roles.id, slug: roles.slug });
  const ids = new Map(rows.map((r) => [r.slug, r.id]));

  const retired = await tx
    .update(roles)
    .set({ retiredAt: sql`now()` })
    .where(and(isNull(roles.retiredAt), sql`${roles.updatedAt} < now()`))
    .returning({ id: roles.id });
  built.stats.roles_retired = retired.length;
  return ids;
}

async function repointMerged(tx: Tx, merges: BuiltTaxonomy["merges"]): Promise<number> {
  if (merges.length === 0) return 0;
  const pairs = sql.join(
    merges.map((m) => sql`(${m.from}::text, ${m.into}::text)`),
    sql`, `,
  );
  await tx.execute(sql`
    create temp table merge_pairs on commit drop as
    select f.id as from_id, i.id as into_id
    from (values ${pairs}) as m(from_key, into_key)
    join skills f on f.source_key = m.from_key
    join skills i on i.source_key = m.into_key
  `);
  await tx.execute(sql`
    delete from resume_skills r using merge_pairs p
    where r.skill_id = p.from_id and exists (
      select 1 from resume_skills o
      left join merge_pairs q on q.from_id = o.skill_id
      where o.resume_id = r.resume_id and o.id <> r.id
        and (o.skill_id = p.into_id or (q.into_id = p.into_id and o.id < r.id))
    )
  `);
  const moved = await tx.execute(sql`
    update resume_skills r set skill_id = p.into_id
    from merge_pairs p where r.skill_id = p.from_id
  `);
  return moved.rowCount ?? 0;
}

export async function persistTaxonomy(
  db: Database,
  built: BuiltTaxonomy,
): Promise<{ graphVersion: number }> {
  return db.transaction(async (tx) => {
    const skillIds = await upsertSkills(tx, built);
    const id = (key: string) => {
      const v = skillIds.get(key);
      if (v === undefined) throw new Error(`no id for skill ${key}`);
      return v;
    };
    built.stats.resume_skills_repointed = await repointMerged(tx, built.merges);

    await tx.delete(skillAliases);
    for (const batch of chunk(built.aliases, BATCH)) {
      await tx.insert(skillAliases).values(
        batch.map((a) => ({
          skillId: id(a.sourceKey),
          alias: a.alias,
          aliasNormalized: a.aliasNormalized,
          source: a.source,
          confidence: a.confidence,
        })),
      );
    }

    await tx.delete(skillBroader);
    for (const batch of chunk(built.skillBroader, BATCH)) {
      await tx
        .insert(skillBroader)
        .values(batch.map((b) => ({ skillId: id(b.skillKey), broaderId: id(b.broaderKey) })));
    }

    const roleIds = await upsertRoles(tx, built);
    const roleId = (slug: string) => {
      const v = roleIds.get(slug);
      if (v === undefined) throw new Error(`no id for role ${slug}`);
      return v;
    };

    await tx.delete(roleTitles);
    const titleRows = built.roles.flatMap((r) =>
      r.titles.map((t) => ({
        roleId: roleId(r.slug),
        title: t.title,
        titleNormalized: t.titleNormalized,
        source: t.source,
      })),
    );
    for (const batch of chunk(titleRows, BATCH)) await tx.insert(roleTitles).values(batch);

    await tx.delete(roleSkills);
    for (const batch of chunk(built.roleSkills, BATCH)) {
      await tx.insert(roleSkills).values(
        batch.map((r) => ({
          roleId: roleId(r.roleSlug),
          skillId: id(r.skillKey),
          relation: r.relation,
          importance: r.importance,
          sources: r.sources,
          evidence: r.evidence,
        })),
      );
    }

    await tx.delete(roleTransitions);
    for (const batch of chunk(built.transitions, BATCH)) {
      await tx.insert(roleTransitions).values(
        batch.map((t) => ({
          fromRoleId: roleId(t.from),
          toRoleId: roleId(t.to),
          strength: t.strength,
          sources: t.sources,
        })),
      );
    }

    const [version] = await tx
      .insert(graphVersions)
      .values({ edgeCount: built.transitions.length })
      .returning({ id: graphVersions.id });
    return { graphVersion: version!.id };
  });
}

export async function retiredSkillRefs(db: Database): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(roleSkills)
    .innerJoin(skills, eq(skills.id, roleSkills.skillId))
    .where(sql`${skills.retiredAt} is not null`);
  return rows[0]?.n ?? 0;
}
