import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CurrentRole,
  FitList,
  Gap,
  NextRoles,
  PathList,
  Plan,
  PlanAccepted,
  PlanList,
  RoleDetail,
  RoleList,
} from "@careerpath/contracts";
import type { DbHandle } from "@careerpath/db";
import { createApp } from "../src/app";
import { createCareerRepository } from "../src/modules/career/career.repository";
import { createCareerService } from "../src/modules/career/career.service";
import { createPlanRepository } from "../src/modules/plans/plans.repository";
import { createPlanService } from "../src/modules/plans/plans.service";
import { noopTracer } from "../src/modules/plans/tracer";
import { createPlanProcessor } from "../src/worker/plan";
import { createResumeRepository } from "../src/modules/resumes/resumes.repository";
import { createResumeService } from "../src/modules/resumes/resumes.service";
import { testAuth } from "./helpers/auth";
import { apiTestDb, hasTestDb, seedSkills } from "./helpers/db";
import { EMBEDDING_MODEL } from "@careerpath/data/embed";

const ORIGIN = "http://localhost:3100";
const { auth, signIn } = testAuth();
const owner = signIn();
const COOKIE = owner.cookie;
const STRANGER = signIn().cookie;

describe.skipIf(!hasTestDb)("career API", () => {
  let handle: DbHandle;
  let app: ReturnType<typeof createApp>;
  let skill: Map<string, number>;
  let role: Map<string, number>;
  let resumeId: string;
  let pendingId: string;
  let career: ReturnType<typeof createCareerService>;
  const queued: string[] = [];

  beforeAll(async () => {
    handle = await apiTestDb();
    skill = await seedSkills(handle, [
      { label: "Python (computer programming)", kind: "knowledge" },
      { label: "Java (computer programming)", kind: "knowledge" },
      { label: "PostgreSQL", kind: "knowledge" },
      { label: "MySQL", kind: "knowledge" },
      { label: "SQL", kind: "knowledge" },
      { label: "Docker" },
      { label: "Terraform" },
      { label: "computer programming", kind: "knowledge" },
      { label: "debug software", kind: "skill" },
    ]);
    const q = (text: string, values: unknown[] = []) => handle.pool.query(text, values);
    for (const [label, group] of [
      ["Python (computer programming)", "general_purpose_language"],
      ["Java (computer programming)", "general_purpose_language"],
      ["PostgreSQL", "relational_database"],
      ["MySQL", "relational_database"],
    ] as const) {
      await q(`update skills set substitution_group = $2 where id = $1`, [skill.get(label), group]);
    }
    for (const [narrower, broader] of [
      ["Java (computer programming)", "computer programming"],
      ["MySQL", "SQL"],
    ] as const) {
      await q(`insert into skill_broader (skill_id, broader_id) values ($1, $2)`, [
        skill.get(narrower),
        skill.get(broader),
      ]);
    }

    role = new Map();
    for (const [slug, level, entry] of [
      ["junior-developer", 1, true],
      ["backend-developer", 2, false],
      ["devops-engineer", 2, false],
      ["software-architect", 3, false],
    ] as const) {
      const { rows } = await q(
        `insert into roles (slug, title, family, description, is_entry_level, level, esco_occupation_uris, onet_soc_codes, survey_roles)
         values ($1, $2, 'engineering', $3, $4, $5, '{}', '{}', '{}') returning id`,
        [slug, slug.replace(/-/g, " "), `${slug} description`, entry, level],
      );
      role.set(slug, rows[0].id);
    }
    const requirement = async (
      slug: string,
      label: string,
      relation: string,
      importance: number,
      sources = ["survey"],
    ) =>
      q(
        `insert into role_skills (role_id, skill_id, relation, importance, sources, evidence) values ($1, $2, $3, $4, $5, '{}')`,
        [role.get(slug), skill.get(label), relation, importance, sources],
      );
    await requirement("backend-developer", "Python (computer programming)", "essential", 0.7);
    await requirement("backend-developer", "PostgreSQL", "essential", 0.7);
    await requirement("backend-developer", "SQL", "essential", 0.75);
    await requirement("backend-developer", "Docker", "essential", 0.6);
    await requirement("backend-developer", "debug software", "essential", 0.55, ["esco"]);
    await requirement("junior-developer", "Java (computer programming)", "essential", 0.6);
    await requirement("devops-engineer", "Docker", "essential", 0.8);
    await requirement("devops-engineer", "Terraform", "essential", 0.7);
    await requirement("software-architect", "computer programming", "essential", 0.6);
    await requirement("software-architect", "SQL", "essential", 0.6);
    await requirement("software-architect", "Docker", "essential", 0.6);
    await requirement("software-architect", "Terraform", "essential", 0.6);

    for (const [from, to, strength] of [
      ["junior-developer", "backend-developer", 0.8],
      ["junior-developer", "devops-engineer", 0.5],
      ["backend-developer", "software-architect", 0.8],
      ["backend-developer", "devops-engineer", 0.5],
      ["devops-engineer", "software-architect", 0.9],
      ["software-architect", "junior-developer", 0.2],
    ] as const) {
      await q(
        `insert into role_transitions (from_role_id, to_role_id, strength, sources) values ($1, $2, $3, '{manual}')`,
        [role.get(from), role.get(to), strength],
      );
    }
    await q(`insert into graph_versions (edge_count) values (6)`);

    const repo = createResumeRepository(handle.db);
    const insert = async (sha: string) =>
      (await repo.insert({
        ownerHash: owner.ownerHash,
        sourceType: "text",
        sha256: sha,
        sizeBytes: 10,
        content: null,
        text: "resume",
        expiresAt: new Date(Date.now() + 86_400_000),
      }))!.id;
    resumeId = await insert("a".repeat(64));
    pendingId = await insert("b".repeat(64));
    await q(`update resumes set status = 'succeeded' where id = $1`, [resumeId]);
    for (const label of ["Java (computer programming)", "MySQL"]) {
      await q(
        `insert into resume_skills (resume_id, skill_id, mention, evidence, section, explicit, source, match_tier, match_score, confidence)
         values ($1, $2, $3, $3, 'skills', true, 'llm', 'alias', 1, 1)`,
        [resumeId, skill.get(label), label],
      );
    }

    career = createCareerService({
      repo: createCareerRepository(handle.db),
      groupLabel: (s) => (s === "general_purpose_language" ? "a programming language" : s),
      settings: { transferCredit: 0.5, fitPrior: 4, beta: 0 },
    });
    app = createApp({
      env: { ROLE: "api", WEB_ORIGIN: ORIGIN, NODE_ENV: "test" },
      logger: pino({ level: "silent" }),
      auth,
      probes: { postgres: async () => 1, redisQueue: async () => 1, redisCache: async () => 1 },
      resumes: {
        service: createResumeService({
          repo,
          retentionDays: 30,
          queue: { enqueue: async () => {}, cancel: async () => {} },
        }),
        repo,
        hub: { subscribe: () => () => {} },
        uploadMaxBytes: 64 * 1024,
        uploadLimiter: (_req, _res, next) => next(),
      },
      career,
      plans: {
        service: createPlanService({
          plans: createPlanRepository(handle.db),
          resumes: repo,
          career,
          enqueue: async (id) => {
            queued.push(id);
          },
          defaultMode: "agent",
        }),
        repo: createPlanRepository(handle.db),
        hub: { subscribe: () => () => {} },
        limiter: (_req, _res, next) => next(),
      },
    });
  });

  afterAll(async () => {
    await handle?.close();
  });

  it("finds paths with a recursive query: strongest first, no cycles, within the hop limit", async () => {
    const repo = createCareerRepository(handle.db);
    const paths = await repo.paths(
      role.get("junior-developer")!,
      role.get("software-architect")!,
      4,
      10,
    );
    const slugs = new Map([...role].map(([s, id]) => [id, s]));
    expect(paths.map((p) => p.roleIds.map((id) => slugs.get(id)))).toEqual([
      ["junior-developer", "backend-developer", "software-architect"],
      ["junior-developer", "devops-engineer", "software-architect"],
      ["junior-developer", "backend-developer", "devops-engineer", "software-architect"],
    ]);
    expect(paths[0]!.strengths).toEqual([0.8, 0.8]);
    expect(
      await repo.paths(role.get("junior-developer")!, role.get("software-architect")!, 1, 10),
    ).toEqual([]);
  });

  it("expands a profile with broader skills from the hierarchy", async () => {
    const repo = createCareerRepository(handle.db);
    const rows = await repo.profileRows([skill.get("MySQL")!]);
    expect(rows.ancestors).toEqual([{ skillId: skill.get("MySQL"), ancestorId: skill.get("SQL") }]);
  });

  it("keeps the role catalogue and paths behind sign-in", async () => {
    await request(app).get("/roles").expect(401);
    await request(app).get("/roles/backend-developer").expect(401);
    await request(app).get("/paths?from=junior-developer&to=software-architect").expect(401);
    await request(app).get(`/resumes/${resumeId}/gap?role=backend-developer`).expect(401);
  });

  it("lists roles and shows a role's grouped requirements, practices and next moves", async () => {
    const list = RoleList.parse(
      (await request(app).get("/roles").set("Cookie", COOKIE).expect(200)).body,
    );
    expect(list.items.map((r) => r.slug)).toContain("backend-developer");

    const detail = RoleDetail.parse(
      (await request(app).get("/roles/backend-developer").set("Cookie", COOKIE).expect(200)).body,
    );
    expect(detail.requirements.map((r) => r.label)).toEqual([
      "SQL",
      "PostgreSQL",
      "Python (computer programming)",
      "Docker",
    ]);
    expect(detail.practices.map((p) => p.label)).toEqual(["debug software"]);
    expect(detail.next.map((n) => n.slug)).toEqual(["software-architect", "devops-engineer"]);

    await request(app).get("/roles/nope").set("Cookie", COOKIE).expect(404);
    await request(app).get("/roles/Bad%20Slug").set("Cookie", COOKIE).expect(404);
  });

  it("returns ranked paths between two roles", async () => {
    const body = PathList.parse(
      (
        await request(app)
          .get("/paths?from=junior-developer&to=software-architect")
          .set("Cookie", COOKIE)
          .expect(200)
      ).body,
    );
    expect(body.items).toHaveLength(3);
    expect(body.items[0]!.steps.map((s) => s.slug)).toEqual([
      "junior-developer",
      "backend-developer",
      "software-architect",
    ]);
    expect(body.items[0]!.likelihood).toBe(0.64);
    expect(body.items[0]!.steps.map((s) => s.sources)).toEqual([[], ["manual"], ["manual"]]);
    await request(app).get("/paths?from=junior-developer").set("Cookie", COOKIE).expect(400);
  });

  it("computes a resume's gap: substitutes, broader skills and transferable credit", async () => {
    const res = await request(app)
      .get(`/resumes/${resumeId}/gap?role=backend-developer`)
      .set("Cookie", COOKIE)
      .expect(200);
    const gap = Gap.parse(res.body);
    const status = Object.fromEntries(gap.items.map((i) => [i.label, i.status]));
    expect(status).toEqual({
      SQL: "met",
      "Python (computer programming)": "transferable",
      PostgreSQL: "transferable",
      Docker: "missing",
    });
    expect(gap.essential).toEqual({ met: 1, transferable: 2, missing: 1 });
    expect(gap.readiness).toBeCloseTo((0.75 + 0.35 + 0.35) / (0.75 + 0.7 + 0.7 + 0.6), 3);
  });

  it("ranks roles by fit, suggests next roles and personal paths", async () => {
    const fit = FitList.parse(
      (await request(app).get(`/resumes/${resumeId}/fit`).set("Cookie", COOKIE).expect(200)).body,
    );
    expect(fit.items[0]!.slug).toBe("backend-developer");
    const junior = fit.items.find((i) => i.slug === "junior-developer")!;
    expect(junior.readiness).toBe(1);
    expect(junior.score).toBeLessThan(fit.items[0]!.score);

    const next = NextRoles.parse(
      (await request(app).get(`/resumes/${resumeId}/next-roles`).set("Cookie", COOKIE).expect(200))
        .body,
    );
    expect(next.inferred).toBe(true);
    expect(next.basis).toBe("skills");
    expect(next.confident).toBe(false);

    const current = CurrentRole.parse(
      (
        await request(app)
          .get(`/resumes/${resumeId}/current-role`)
          .set("Cookie", COOKIE)
          .expect(200)
      ).body,
    );
    expect(current).toMatchObject({ basis: "skills", confident: false, title: null });
    expect(current.role.slug).toBe("backend-developer");
    expect(current.candidates[0]!.slug).toBe("backend-developer");
    expect(current.candidates.length).toBeGreaterThan(1);
    expect(next.from.slug).toBe("backend-developer");
    expect(next.items.map((i) => i.slug).slice(0, 2)).toEqual([
      "software-architect",
      "devops-engineer",
    ]);

    const paths = PathList.parse(
      (
        await request(app)
          .get(`/resumes/${resumeId}/paths?to=software-architect`)
          .set("Cookie", COOKIE)
          .expect(200)
      ).body,
    );
    expect(paths.from.slug).toBe("backend-developer");
    expect(paths.items.map((p) => p.hops)).toEqual([1, 2]);
    expect(paths.items[1]!.steps[1]!.readiness).not.toBeNull();
  });

  it("infers the current role from the latest job title when an embedder is available", async () => {
    const vec = (i: number) => Array.from({ length: 384 }, (_, j) => (j === i ? 1 : 0));
    for (const [slug, i] of [
      ["junior-developer", 0],
      ["devops-engineer", 1],
    ] as const) {
      await handle.pool.query(
        `insert into role_titles (role_id, title, title_normalized, source, embedding, embedding_model) values ($1, $2, lower($2), 'seed', $3::vector, $4)`,
        [role.get(slug), slug, `[${vec(i).join(",")}]`, EMBEDDING_MODEL],
      );
    }
    await handle.pool.query(
      `insert into resume_experiences (resume_id, position, title, organization, start_date, end_date, is_current, evidence)
       values ($1, 0, 'Platform SRE', null, null, null, true, 'Platform SRE')`,
      [resumeId],
    );
    career = createCareerService({
      repo: createCareerRepository(handle.db),
      groupLabel: (s) => s,
      embed: async (texts) => texts.map(() => vec(1)),
    });
    const profile = await career.profileForResume(resumeId);
    expect(profile.title).toBe("Platform SRE");
    const inferred = await career.currentRole(profile);
    expect(inferred).toMatchObject({
      basis: "title",
      confident: true,
      title: "Platform SRE",
      role: { slug: "devops-engineer" },
    });
    expect(inferred.candidates[0]!.score).toBeGreaterThan(inferred.candidates[1]!.score);

    const strict = createCareerService({
      repo: createCareerRepository(handle.db),
      groupLabel: (s) => s,
      embed: async (texts) => texts.map(() => vec(1)),
      settings: { confidentMargin: 100 },
    });
    expect((await strict.currentRole(profile)).confident).toBe(false);
    const given = await strict.nextRoles(profile, "junior-developer");
    expect(given).toMatchObject({ basis: "given", confident: true, inferred: false });
  });

  it("hides other people's resumes and refuses unfinished ones", async () => {
    await request(app).get(`/resumes/${resumeId}/fit`).set("Cookie", STRANGER).expect(404);
    await request(app).get(`/resumes/${resumeId}/fit`).expect(401);
    await request(app).get(`/resumes/not-a-uuid/fit`).set("Cookie", COOKIE).expect(404);
    const pending = await request(app)
      .get(`/resumes/${pendingId}/fit`)
      .set("Cookie", COOKIE)
      .expect(409);
    expect(pending.body.error.code).toBe("resume_not_ready");
    await request(app).get(`/resumes/${resumeId}/gap?role=nope`).set("Cookie", COOKIE).expect(404);
  });

  it("queues a plan, builds it in the worker, and serves it to its owner only", async () => {
    const accepted = PlanAccepted.parse(
      (
        await request(app)
          .post(`/resumes/${resumeId}/plans`)
          .set("Cookie", COOKIE)
          .set("Origin", ORIGIN)
          .send({ target: "junior-developer", weeks: 4, hoursPerWeek: 8 })
          .expect(202)
      ).body,
    );
    expect(queued).toEqual([accepted.id]);

    const process = createPlanProcessor({
      plans: createPlanRepository(handle.db),
      career,
      models: [],
      tracer: noopTracer,
      logger: pino({ level: "silent" }),
      llmTimeoutMs: 1000,
    });
    const job = {
      id: accepted.id,
      data: { planId: accepted.id },
      attemptsMade: 0,
      opts: { attempts: 2 },
      updateProgress: async () => undefined,
    };
    expect(await process(job as never)).toEqual({ status: "succeeded" });
    await createPlanRepository(handle.db).setStep(accepted.id, "late step");

    const plan = Plan.parse(
      (
        await request(app)
          .get(`/resumes/${resumeId}/plans/${accepted.id}`)
          .set("Cookie", COOKIE)
          .expect(200)
      ).body,
    );
    expect(plan).toMatchObject({ status: "succeeded", mode: "agent", degraded: true, issues: [] });
    expect(plan.seniority).toEqual({ level: null, years: null, basis: "unknown" });
    expect(plan.plan!.path.map((r) => r.slug).at(-1)).toBe("junior-developer");
    expect(plan.plan!.weeks).toEqual([]);
    expect(plan.plan!.summary).toContain("already have every essential skill");
    expect(plan.usage).toMatchObject({ llmCalls: 0 });

    const list = PlanList.parse(
      (await request(app).get(`/resumes/${resumeId}/plans`).set("Cookie", COOKIE).expect(200)).body,
    );
    expect(list.items.map((i) => i.id)).toEqual([accepted.id]);

    const events = await request(app)
      .get(`/resumes/${resumeId}/plans/${accepted.id}/events`)
      .set("Cookie", COOKIE)
      .expect(200);
    expect(events.text).toContain('"status":"succeeded"');

    await request(app)
      .get(`/resumes/${resumeId}/plans/${accepted.id}`)
      .set("Cookie", STRANGER)
      .expect(404);
    expect(await process(job as never)).toEqual({ status: "skipped" });

    const revise = (planId: string, body: object) =>
      request(app)
        .post(`/resumes/${resumeId}/plans/${planId}/revise`)
        .set("Cookie", COOKIE)
        .set("Origin", ORIGIN)
        .send(body);
    const revision = PlanAccepted.parse(
      (await revise(accepted.id, { message: "Make it 6 weeks at 10 hours" }).expect(202)).body,
    );
    expect(queued.at(-1)).toBe(revision.id);
    await revise(revision.id, { message: "again" }).expect(409);
    expect(
      await process({ ...job, id: revision.id, data: { planId: revision.id } } as never),
    ).toEqual({ status: "succeeded" });
    const revised = Plan.parse(
      (
        await request(app)
          .get(`/resumes/${resumeId}/plans/${revision.id}`)
          .set("Cookie", COOKIE)
          .expect(200)
      ).body,
    );
    expect(revised).toMatchObject({
      parentId: accepted.id,
      message: "Make it 6 weeks at 10 hours",
      weeks: 6,
      hoursPerWeek: 10,
      target: "junior-developer",
      status: "succeeded",
    });
    const thread = PlanList.parse(
      (await request(app).get(`/resumes/${resumeId}/plans`).set("Cookie", COOKIE).expect(200)).body,
    );
    expect(thread.items.map((i) => [i.id, i.parentId])).toEqual([
      [revision.id, accepted.id],
      [accepted.id, null],
    ]);
    expect(
      (await revise(accepted.id, { message: "30 weeks please" }).expect(400)).body.error.code,
    ).toBe("invalid_budget");
    await revise(accepted.id, { message: "" }).expect(400);
    await request(app)
      .post(`/resumes/${resumeId}/plans/${accepted.id}/revise`)
      .set("Origin", ORIGIN)
      .set("Cookie", STRANGER)
      .send({ message: "x" })
      .expect(404);
  });

  it("flags a plan made before the resume's skills changed and never rewrites a revised plan", async () => {
    const repo = createPlanRepository(handle.db);
    const base = {
      resumeId,
      ownerHash: owner.ownerHash,
      mode: "agent" as const,
      fromRole: null,
      targetRole: "devops-engineer",
      weeks: 4,
      hoursPerWeek: 8,
    };
    const parent = await repo.insert(base);
    await handle.pool.query(
      "update plans set status = 'succeeded', degraded = true, upgrade_at = now(), created_at = now() - interval '1 hour' where id = $1",
      [parent.id],
    );
    expect((await repo.forOwner(parent.id, owner.ownerHash))!.outdated).toBe(false);
    await handle.pool.query("update resumes set completed_at = now() where id = $1", [resumeId]);
    expect((await repo.forOwner(parent.id, owner.ownerHash))!.outdated).toBe(true);

    expect(await repo.hasRevisions(parent.id)).toBe(false);
    await repo.insert({ ...base, parentId: parent.id, message: "shorter" });
    expect(await repo.hasRevisions(parent.id)).toBe(true);
    const process = createPlanProcessor({
      plans: repo,
      career,
      models: [],
      tracer: noopTracer,
      logger: pino({ level: "silent" }),
      llmTimeoutMs: 1000,
    });
    const job = { id: "u", data: { planId: parent.id, upgrade: 1 }, attemptsMade: 0, opts: {} };
    expect(await process(job as never)).toEqual({ status: "skipped" });
    const after = (await repo.forOwner(parent.id, owner.ownerHash))!;
    expect(after.upgradeAt).toBeNull();
    expect(after.degraded).toBe(true);
  });

  it("refuses plans for unfinished resumes, unknown roles and bad budgets", async () => {
    const post = (id: string, body: object) =>
      request(app)
        .post(`/resumes/${id}/plans`)
        .set("Cookie", COOKIE)
        .set("Origin", ORIGIN)
        .send(body);
    expect((await post(pendingId, { target: "devops-engineer" }).expect(409)).body.error.code).toBe(
      "resume_not_ready",
    );
    await post(resumeId, { target: "Not A Slug!" }).expect(400);
    await post(resumeId, { target: "no-such-role" }).expect(404);
    await post(resumeId, { target: "devops-engineer", weeks: 100 }).expect(400);
    await request(app)
      .post(`/resumes/${resumeId}/plans`)
      .set("Origin", "https://evil.example")
      .set("Cookie", COOKIE)
      .send({ target: "devops-engineer" })
      .expect(403);
  });
  it("answers 401 to anonymous callers and 404 to other users on every resume route", async () => {
    const { rows } = await handle.pool.query("select id from plans where resume_id = $1 limit 1", [
      resumeId,
    ]);
    const planId = rows[0].id as string;
    const base = `/resumes/${resumeId}`;
    const routes: [string, string, object?][] = [
      ["get", base],
      ["get", `${base}/events`],
      ["delete", base],
      ["get", `${base}/current-role`],
      ["get", `${base}/fit`],
      ["get", `${base}/gap?role=backend-developer`],
      ["get", `${base}/next-roles`],
      ["get", `${base}/paths?to=backend-developer`],
      ["post", `${base}/plans`, { target: "backend-developer" }],
      ["get", `${base}/plans`],
      ["get", `${base}/plans/${planId}`],
      ["get", `${base}/plans/${planId}/events`],
      ["post", `${base}/plans/${planId}/revise`, { message: "make it 6 weeks" }],
    ];
    const call = (method: string, path: string, body?: object, cookie?: string) => {
      const r = (request(app) as unknown as Record<string, (p: string) => request.Test>)[method]!(
        path,
      ).set("Origin", ORIGIN);
      if (cookie) r.set("Cookie", cookie);
      return body ? r.send(body) : r;
    };
    for (const [method, path, body] of routes) {
      const anon = await call(method, path, body);
      expect([method, path, anon.status]).toEqual([method, path, 401]);
      const stranger = await call(method, path, body, STRANGER);
      expect([method, path, stranger.status]).toEqual([method, path, 404]);
    }
    expect((await call("get", "/resumes", undefined, STRANGER)).body).toEqual({ items: [] });
    expect((await call("get", `${base}/fit`, undefined, COOKIE)).status).toBe(200);
  });
});
