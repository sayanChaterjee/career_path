import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runMigrations, type DbHandle } from "@careerpath/db";
import { buildTaxonomy } from "../src/import/build";
import { persistTaxonomy } from "../src/import/persist";
import { resolveSkill } from "../src/resolve";
import { fixtureOptions, fixtureSeeds, fixtureSources } from "./fixtures/sources";

const url = process.env.TEST_DATABASE_URL;
const safe = !!url && new URL(url).pathname.replace("/", "").endsWith("_test");

if (!safe && process.env.CI) {
  throw new Error("CI must run the integration tests: set TEST_DATABASE_URL to a *_test database");
}

describe.skipIf(!safe)("persistTaxonomy against Postgres", () => {
  let handle: DbHandle;

  const ids = async () =>
    (
      await handle.db.execute<{ source_key: string; id: number }>(
        sql`select source_key, id from skills order by id`,
      )
    ).rows;

  beforeAll(async () => {
    handle = createDb(url!, { max: 2 });
    await runMigrations(handle.db);
    await handle.db.execute(
      sql`truncate role_transitions, role_skills, skill_aliases, roles, skills, graph_versions, data_imports restart identity cascade`,
    );
  });

  afterAll(async () => {
    await handle?.close();
  });

  it("writes the taxonomy and resolves aliases the way the builder ranked them", async () => {
    const built = buildTaxonomy(fixtureSources(), fixtureSeeds(), fixtureOptions);
    const { graphVersion } = await persistTaxonomy(handle.db, built);
    expect(graphVersion).toBe(1);

    expect((await resolveSkill(handle.db, "Postgres"))?.label).toBe("PostgreSQL");
    expect(await resolveSkill(handle.db, "tensorflow")).toMatchObject({
      label: "TensorFlow",
      kind: "technology",
    });
    expect((await resolveSkill(handle.db, "k8s"))?.label).toBe("Kubernetes");
  });

  it("is idempotent: a second import keeps every skill id and changes no counts", async () => {
    const before = await ids();
    const built = buildTaxonomy(fixtureSources(), fixtureSeeds(), fixtureOptions);
    const { graphVersion } = await persistTaxonomy(handle.db, built);
    expect(graphVersion).toBe(2);
    expect(await ids()).toEqual(before);
  });

  it("stores substitution groups and the skill hierarchy", async () => {
    await persistTaxonomy(
      handle.db,
      buildTaxonomy(fixtureSources(), fixtureSeeds(), fixtureOptions),
    );
    const groups = await handle.db.execute<{ label: string; substitution_group: string }>(
      sql`select label, substitution_group from skills where substitution_group is not null order by label`,
    );
    expect(groups.rows.map((r) => r.label)).toEqual(["Docker", "Kubernetes", "PostgreSQL"]);
    const broader = await handle.db.execute<{ narrower: string; broader: string }>(sql`
      select n.label as narrower, b.label as broader from skill_broader sb
      join skills n on n.id = sb.skill_id join skills b on b.id = sb.broader_id order by 1`);
    expect(broader.rows).toEqual([
      { narrower: "PostgreSQL", broader: "SQL" },
      { narrower: "Python (computer programming)", broader: "computer programming" },
    ]);
  });

  it("retires roles and skills that disappear from the sources instead of deleting them", async () => {
    const seeds = fixtureSeeds();
    seeds.roles = seeds.roles.filter((r) => r.slug !== "software-architect");
    seeds.groups = seeds.groups!.filter((g) => g.slug !== "container");
    const sources = fixtureSources();
    sources.wikidata = sources.wikidata.filter((w) => w.label !== "Kubernetes");

    const built = buildTaxonomy(sources, seeds, fixtureOptions);
    await persistTaxonomy(handle.db, built);

    const role = (
      await handle.db.execute<{ retired: boolean }>(
        sql`select retired_at is not null as retired from roles where slug = 'software-architect'`,
      )
    ).rows[0];
    expect(role?.retired).toBe(true);

    const k8s = (
      await handle.db.execute<{ retired: boolean }>(
        sql`select retired_at is not null as retired from skills where source_key = 'wd:Q22661306'`,
      )
    ).rows[0];
    expect(k8s?.retired).toBe(true);
    expect(await resolveSkill(handle.db, "k8s")).toBeUndefined();
  });

  it("brings a retired skill back with the same id when it reappears", async () => {
    const before = (await ids()).find((r) => r.source_key === "wd:Q22661306")?.id;
    await persistTaxonomy(
      handle.db,
      buildTaxonomy(fixtureSources(), fixtureSeeds(), fixtureOptions),
    );
    const after = (
      await handle.db.execute<{ id: number; retired: boolean }>(
        sql`select id, retired_at is not null as retired from skills where source_key = 'wd:Q22661306'`,
      )
    ).rows[0];
    expect(after).toEqual({ id: before, retired: false });
  });

  it("points stored resume skills of a merged duplicate at the surviving skill", async () => {
    const [resume] = (
      await handle.db.execute<{ id: string }>(sql`
        insert into resumes (owner_hash, source_type, sha256, size_bytes, expires_at)
        values ('owner', 'text', 'sha', 1, now() + interval '1 day') returning id`)
    ).rows;
    const skill = (sourceKey: string, mention: string) => sql`
      insert into resume_skills (resume_id, skill_id, mention, evidence, section, explicit, source, match_tier, match_score, confidence)
      values (${resume!.id}, (select id from skills where source_key = ${sourceKey}), ${mention}, ${mention}, 'skills', true, 'keyword', 'alias', 1, 0.9)`;
    await handle.db.execute(skill("wd:Q21447895", "TensorFlow"));

    const seeds = fixtureSeeds();
    seeds.merges = [{ from: "wd:Q21447895", label: "TensorFlow", into: "computer vision" }];
    const built = buildTaxonomy(fixtureSources(), seeds, fixtureOptions);
    await persistTaxonomy(handle.db, built);
    expect(built.stats.resume_skills_repointed).toBe(1);

    const rows = await handle.db.execute<{ label: string; retired: boolean }>(sql`
      select s.label, d.retired_at is not null as retired from resume_skills r
      join skills s on s.id = r.skill_id, skills d where d.source_key = 'wd:Q21447895'`);
    expect(rows.rows).toEqual([{ label: "computer vision", retired: true }]);
    await handle.db.execute(sql`delete from resumes where id = ${resume!.id}`);
  });
});
