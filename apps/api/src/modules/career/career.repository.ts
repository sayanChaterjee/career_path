import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";
import type { RoleSummary } from "@careerpath/contracts";
import type { RequirementRow } from "./gap";
import type { Edge, RawPath } from "./graph";
import type { Experience } from "./seniority";
import { EMBEDDING_MODEL } from "@careerpath/data/embed";

export type RoleRow = RoleSummary & { id: number; description: string };

export type Graph = {
  version: number;
  roles: RoleRow[];
  requirements: RequirementRow[];
  edges: Edge[];
};

export function createCareerRepository(db: Database) {
  return {
    async graphVersion(): Promise<number> {
      const { rows } = await db.execute<{ v: number | null }>(
        sql`select max(id)::int as v from graph_versions`,
      );
      return rows[0]?.v ?? 0;
    },

    async loadGraph(version: number): Promise<Graph> {
      const roles = await db.execute<RoleRow>(sql`
        select id, slug, title, family, level, is_entry_level as "isEntryLevel", description
        from roles where retired_at is null order by family, level, slug
      `);
      const requirements = await db.execute<RequirementRow>(sql`
        select rs.role_id as "roleId", rs.skill_id as "skillId", s.label, s.kind, rs.relation,
               rs.importance, rs.sources, s.substitution_group as "group",
               (s.wikidata_id is not null or s.stackoverflow_tag is not null) as concrete
        from role_skills rs
        join roles r on r.id = rs.role_id and r.retired_at is null
        join skills s on s.id = rs.skill_id and s.retired_at is null
      `);
      const edges = await db.execute<Edge>(sql`
        select t.from_role_id as "from", t.to_role_id as "to", t.strength, t.sources
        from role_transitions t
        join roles f on f.id = t.from_role_id and f.retired_at is null
        join roles r on r.id = t.to_role_id and r.retired_at is null
      `);
      return { version, roles: roles.rows, requirements: requirements.rows, edges: edges.rows };
    },

    async resumeSkillIds(resumeId: string): Promise<number[]> {
      const { rows } = await db.execute<{ id: number }>(sql`
        select distinct rs.skill_id as id from resume_skills rs
        join skills s on s.id = rs.skill_id and s.retired_at is null
        where rs.resume_id = ${resumeId} and rs.skill_id is not null
      `);
      return rows.map((r) => r.id);
    },

    async profileRows(skillIds: number[]) {
      const ids = JSON.stringify(skillIds);
      const skills = await db.execute<{ skillId: number; label: string; group: string | null }>(sql`
        select s.id as "skillId", s.label, s.substitution_group as "group"
        from skills s
        join json_array_elements_text(${ids}::json) as x(id) on s.id = x.id::int
        where s.retired_at is null
      `);
      const ancestors = await db.execute<{ skillId: number; ancestorId: number }>(sql`
        with recursive up(skill_id, ancestor_id, depth) as (
          select b.skill_id, b.broader_id, 1
          from skill_broader b
          join json_array_elements_text(${ids}::json) as x(id) on b.skill_id = x.id::int
          union
          select up.skill_id, b.broader_id, up.depth + 1
          from up join skill_broader b on b.skill_id = up.ancestor_id
          where up.depth < 4
        )
        select distinct skill_id as "skillId", ancestor_id as "ancestorId" from up
      `);
      return { skills: skills.rows, ancestors: ancestors.rows };
    },

    async latestTitle(resumeId: string): Promise<string | null> {
      const { rows } = await db.execute<{ title: string }>(sql`
        select title from resume_experiences where resume_id = ${resumeId}
        order by is_current desc, position asc limit 1
      `);
      return rows[0]?.title ?? null;
    },

    async experiences(resumeId: string): Promise<Experience[]> {
      const { rows } = await db.execute<Experience>(sql`
        select title, start_date as "startDate", end_date as "endDate", is_current as "isCurrent"
        from resume_experiences where resume_id = ${resumeId}
        order by is_current desc, position asc
      `);
      return rows;
    },

    async titleSimilarity(embedding: number[]): Promise<Map<number, number>> {
      const { rows } = await db.execute<{ roleId: number; sim: number }>(sql`
        select t.role_id as "roleId", max(1 - (t.embedding <=> ${`[${embedding.join(",")}]`}::vector))::float8 as sim
        from role_titles t join roles r on r.id = t.role_id and r.retired_at is null
        where t.embedding is not null and t.embedding_model = ${EMBEDDING_MODEL}
        group by t.role_id
      `);
      return new Map(rows.map((r) => [r.roleId, Number(r.sim)]));
    },

    async paths(fromId: number, toId: number, maxHops: number, limit: number): Promise<RawPath[]> {
      const { rows } = await db.execute<{ path: number[]; strengths: number[] }>(sql`
        with recursive edges as (
          select t.from_role_id, t.to_role_id, t.strength
          from role_transitions t
          join roles f on f.id = t.from_role_id and f.retired_at is null
          join roles r on r.id = t.to_role_id and r.retired_at is null
        ),
        walk(node, path, strengths, cost) as (
          select e.to_role_id, array[e.from_role_id, e.to_role_id], array[e.strength], -ln(e.strength)
          from edges e where e.from_role_id = ${fromId}
          union all
          select e.to_role_id, w.path || e.to_role_id, w.strengths || e.strength, w.cost - ln(e.strength)
          from walk w join edges e on e.from_role_id = w.node
          where w.node <> ${toId}
            and cardinality(w.path) <= ${maxHops}
            and not e.to_role_id = any(w.path)
        )
        select path, strengths from walk
        where node = ${toId}
        order by cost, cardinality(path), path
        limit ${limit}
      `);
      return rows.map((r) => ({ roleIds: r.path, strengths: r.strengths.map(Number) }));
    },
  };
}

export type CareerRepository = ReturnType<typeof createCareerRepository>;
