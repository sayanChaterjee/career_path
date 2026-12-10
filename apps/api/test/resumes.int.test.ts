import { EventEmitter } from "node:events";
import type { AddressInfo } from "node:net";
import type { Job } from "bullmq";
import { sql } from "drizzle-orm";
import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ResumeCreated, ResumeView } from "@careerpath/contracts";
import type { DbHandle } from "@careerpath/db";
import { createApp } from "../src/app";
import { loadDictionary } from "../src/modules/resumes/extraction/keyword";
import { createMatcher } from "../src/modules/resumes/extraction/matcher";
import type { ProgressHub } from "../src/modules/resumes/progress-hub";
import {
  createResumeRepository,
  type ResumeRepository,
} from "../src/modules/resumes/resumes.repository";
import { createResumeService } from "../src/modules/resumes/resumes.service";
import { createExtractionProcessor } from "../src/worker/extraction";
import { systemProcessor } from "../src/worker/index";
import { SWEEP_JOB, type ExtractionJob, type PingJob } from "../src/worker/queues";
import { testAuth } from "./helpers/auth";
import { apiTestDb, hasTestDb, seedSkills } from "./helpers/db";
import { minimalPdf } from "./helpers/pdf";

const resumeText = `Priya Sharma | priya@example.com | +91 98765 43210

SKILLS
Go, PostgreSQL, Docker, Kubernetes

EXPERIENCE
Software Engineer, Acme Payments, 2023 - present
- Designed a ledger service in Go on PostgreSQL handling two million transactions a day.
- Ran services on Docker and Kubernetes with careful capacity planning and on-call runbooks.`;

const ORIGIN = "http://localhost:3100";

describe.skipIf(!hasTestDb)("resumes API", () => {
  let handle: DbHandle;
  let repo: ResumeRepository;
  let enqueued: string[];
  let cancelled: string[];
  let failEnqueue: boolean;
  const events = new EventEmitter();
  const hub: ProgressHub = {
    subscribe: (id, listener) => {
      events.on(id, listener);
      return () => events.off(id, listener);
    },
  };
  let app: ReturnType<typeof createApp>;
  const { auth, signIn } = testAuth();
  const signedIn = () => request.agent(app).set("Cookie", signIn().cookie);
  let process: ReturnType<typeof createExtractionProcessor>;

  beforeAll(async () => {
    handle = await apiTestDb();
    await seedSkills(handle, [
      { label: "Go" },
      { label: "PostgreSQL" },
      { label: "Docker" },
      { label: "Kubernetes" },
    ]);
    repo = createResumeRepository(handle.db);
    const service = createResumeService({
      repo,
      retentionDays: 30,
      queue: {
        enqueue: async (id) => {
          if (failEnqueue) throw new Error("redis down");
          enqueued.push(id);
        },
        cancel: async (id) => {
          cancelled.push(id);
        },
      },
    });
    app = createApp({
      env: { ROLE: "all", WEB_ORIGIN: ORIGIN, NODE_ENV: "test" },
      logger: pino({ level: "silent" }),
      probes: { postgres: async () => 1, redisQueue: async () => 1, redisCache: async () => 1 },
      auth,
      resumes: {
        service,
        repo,
        hub,
        uploadMaxBytes: 64 * 1024,
        uploadLimiter: (_req, _res, next) => next(),
        sse: { heartbeatMs: 50, pollMs: 100, maxMs: 5_000 },
      },
    });
    const dictionary = loadDictionary(handle.db);
    process = createExtractionProcessor({
      repo,
      logger: pino({ level: "silent" }),
      pipeline: {
        mode: "keyword",
        llm: [],
        dictionary: () => dictionary,
        matcher: createMatcher({ db: handle.db, trigramMin: 0.6, vectorMin: 0.8 }),
      },
    });
  });

  beforeEach(async () => {
    enqueued = [];
    cancelled = [];
    failEnqueue = false;
    await handle.db.execute(sql`truncate resumes cascade`);
  });

  afterAll(async () => {
    await handle?.close();
  });

  function job(resumeId: string, attemptsMade = 0): Job<ExtractionJob> {
    return {
      id: resumeId,
      data: { resumeId },
      attemptsMade,
      opts: { attempts: 3 },
      updateProgress: async () => events.emit(resumeId),
    } as unknown as Job<ExtractionJob>;
  }

  async function upload(agent = signedIn(), body: object = { text: resumeText }) {
    const res = await agent.post("/resumes").set("Origin", ORIGIN).send(body);
    return { agent, res };
  }

  it("accepts pasted text from a signed-in user and queues one job", async () => {
    const { res } = await upload();
    expect(res.status).toBe(202);
    const body = ResumeCreated.parse(res.body);
    expect(body).toMatchObject({ status: "queued", duplicate: false });
    expect(res.headers.location).toBe(`/api/resumes/${body.id}`);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(enqueued).toEqual([body.id]);
  });

  it("extracts skills with evidence and stores only redacted text", async () => {
    const { agent, res } = await upload();
    const { id } = res.body;
    await expect(process(job(id))).resolves.toMatchObject({ status: "succeeded", mode: "keyword" });

    const view = ResumeView.parse((await agent.get(`/resumes/${id}`)).body);
    expect(view.status).toBe("succeeded");
    expect(view.degraded).toBe(false);
    expect(view.skills.map((s) => s.label).sort()).toEqual([
      "Docker",
      "Go",
      "Kubernetes",
      "PostgreSQL",
    ]);
    expect(view.skills.every((s) => s.evidence.length > 0 && s.evidenceStart !== null)).toBe(true);

    const stored = await handle.pool.query("select text, content from resumes where id = $1", [id]);
    expect(stored.rows[0].content).toBeNull();
    expect(stored.rows[0].text).not.toContain("priya@example.com");
    expect(stored.rows[0].text).not.toContain("98765");
  });

  it("returns the existing resume for a duplicate upload without queueing again", async () => {
    const { agent, res } = await upload();
    const again = await upload(agent);
    expect(again.res.status).toBe(200);
    expect(again.res.body).toMatchObject({ id: res.body.id, duplicate: true });
    expect(enqueued).toHaveLength(1);
  });

  it("refuses requests without a valid session", async () => {
    const { res } = await upload();
    for (const cookie of [undefined, "cp_session=forged", `cp_session=${"x".repeat(43)}`]) {
      const anon = request(app).get(`/resumes/${res.body.id}`);
      if (cookie) anon.set("Cookie", cookie);
      const answer = await anon;
      expect(answer.status).toBe(401);
      expect(answer.body.error.code).toBe("unauthenticated");
    }
    expect((await request(app).get("/resumes")).status).toBe(401);
    expect((await request(app).get(`/resumes/${res.body.id}/events`)).status).toBe(401);
    expect(
      (await request(app).post("/resumes").set("Origin", ORIGIN).send({ text: resumeText })).status,
    ).toBe(401);
  });

  it("hides one owner's resumes from another", async () => {
    const { res } = await upload();
    const stranger = signedIn();
    expect((await stranger.get(`/resumes/${res.body.id}`)).status).toBe(404);
    expect((await stranger.delete(`/resumes/${res.body.id}`).set("Origin", ORIGIN)).status).toBe(
      404,
    );
    expect((await stranger.get(`/resumes/${res.body.id}/events`)).status).toBe(404);
    expect((await stranger.get("/resumes")).body).toEqual({ items: [] });
  });

  it("parses an uploaded PDF", async () => {
    const agent = signedIn();
    const pdf = minimalPdf(resumeText.split("\n"));
    const res = await agent.post("/resumes").set("Origin", ORIGIN).attach("file", pdf, "cv.pdf");
    expect(res.status).toBe(202);
    await process(job(res.body.id));
    const view = (await agent.get(`/resumes/${res.body.id}`)).body;
    expect(view).toMatchObject({ status: "succeeded", sourceType: "pdf" });
    expect(view.skills.map((s: { label: string }) => s.label)).toContain("PostgreSQL");
  });

  it("rejects unsupported, oversized, short and cross-site uploads", async () => {
    const agent = signedIn();
    const zip = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from("xl/workbook.xml"),
    ]);
    expect(
      (await agent.post("/resumes").set("Origin", ORIGIN).attach("file", zip, "cv.pdf")).body.error
        .code,
    ).toBe("unsupported_file");
    const big = await agent
      .post("/resumes")
      .set("Origin", ORIGIN)
      .attach("file", Buffer.alloc(70 * 1024, 65), "cv.txt");
    expect(big.status).toBe(413);
    const short = await agent.post("/resumes").set("Origin", ORIGIN).send({ text: "Go developer" });
    expect(short.status).toBe(400);
    const evil = await agent
      .post("/resumes")
      .set("Origin", "https://evil.example")
      .send({ text: resumeText });
    expect(evil.status).toBe(403);
    expect(enqueued).toEqual([]);
  });

  it("marks the resume failed when the queue is down", async () => {
    failEnqueue = true;
    const { agent, res } = await upload();
    expect(res.status).toBe(503);
    const list = (await agent.get("/resumes")).body.items;
    expect(list).toEqual([expect.objectContaining({ status: "failed" })]);
  });

  it("fails a PDF with no text with a clear reason, and lets the user retry", async () => {
    const agent = signedIn();
    const empty = minimalPdf([]);
    const res = await agent
      .post("/resumes")
      .set("Origin", ORIGIN)
      .attach("file", empty, "scan.pdf");
    await expect(process(job(res.body.id))).rejects.toThrow(/no_text/);
    const view = (await agent.get(`/resumes/${res.body.id}`)).body;
    expect(view).toMatchObject({ status: "failed", error: { code: "no_text" } });

    const retry = await agent
      .post("/resumes")
      .set("Origin", ORIGIN)
      .attach("file", empty, "scan.pdf");
    expect(retry.status).toBe(202);
    expect(retry.body).toMatchObject({ id: res.body.id, status: "queued", duplicate: true });
  });

  it("streams status changes over SSE until the resume is done", async () => {
    const { cookie } = signIn();
    const { res } = await upload(request.agent(app).set("Cookie", cookie));
    const id = res.body.id;
    const server = app.listen(0);
    try {
      const port = (server.address() as AddressInfo).port;
      const response = await fetch(`http://127.0.0.1:${port}/resumes/${id}/events`, {
        headers: { cookie },
      });
      expect(response.headers.get("content-type")).toMatch(/text\/event-stream/);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let text = "";
      const first = await reader.read();
      text += decoder.decode(first.value);
      expect(text).toMatch(/"status":"queued"/);

      await process(job(id));
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        text += decoder.decode(value);
      }
      const statuses = [...text.matchAll(/"status":"(\w+)"/g)].map((m) => m[1]);
      expect(statuses[0]).toBe("queued");
      expect(statuses.at(-1)).toBe("succeeded");
    } finally {
      server.close();
    }
  });

  it("caps how many live streams one user can hold open", async () => {
    const { cookie } = signIn();
    const { res } = await upload(request.agent(app).set("Cookie", cookie));
    const server = app.listen(0);
    const controllers: AbortController[] = [];
    try {
      const port = (server.address() as AddressInfo).port;
      const open = async () => {
        const controller = new AbortController();
        controllers.push(controller);
        return fetch(`http://127.0.0.1:${port}/resumes/${res.body.id}/events`, {
          headers: { cookie },
          signal: controller.signal,
        });
      };
      for (let i = 0; i < 6; i++) expect((await open()).status).toBe(200);
      const refused = await open();
      expect(refused.status).toBe(429);
      expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
        "too_many_streams",
      );

      controllers[0]!.abort();
      await new Promise((r) => setTimeout(r, 100));
      expect((await open()).status).toBe(200);
      const other = signIn();
      expect(
        (await request(app).get(`/resumes/${res.body.id}/events`).set("Cookie", other.cookie))
          .status,
      ).toBe(404);
    } finally {
      controllers.forEach((c) => c.abort());
      server.close();
    }
  });

  it("deletes a resume with its skills, and expired resumes are swept", async () => {
    const { agent, res } = await upload();
    await process(job(res.body.id));
    expect((await agent.delete(`/resumes/${res.body.id}`).set("Origin", ORIGIN)).status).toBe(204);
    expect(cancelled).toEqual([res.body.id]);
    expect((await agent.get(`/resumes/${res.body.id}`)).status).toBe(404);
    const left = await handle.pool.query("select count(*)::int as n from resume_skills");
    expect(left.rows[0].n).toBe(0);

    const second = await upload(agent, { text: `${resumeText}\nAlso: Docker Compose.` });
    await handle.pool.query(
      "update resumes set expires_at = now() - interval '1 day' where id = $1",
      [second.res.body.id],
    );
    expect(await repo.deleteExpired()).toBe(1);
  });

  it("re-queues resumes stuck in a non-final state, and only those", async () => {
    const stuck = (await upload()).res.body.id;
    const fresh = (await upload(signedIn(), { text: `${resumeText}\nAlso: Redis.` })).res.body.id;
    await handle.pool.query(
      "update resumes set updated_at = now() - interval '1 hour' where id = $1",
      [stuck],
    );
    const requeued: string[] = [];
    const sweep = systemProcessor(
      repo,
      async (id) => void requeued.push(id),
      pino({ level: "silent" }),
    );
    const result = await sweep({ name: SWEEP_JOB, data: {} } as unknown as Job<PingJob>);
    expect(result).toEqual({ requeued: 1 });
    expect(requeued).toEqual([stuck]);
    expect(requeued).not.toContain(fresh);
    expect(await sweep({ name: SWEEP_JOB, data: {} } as unknown as Job<PingJob>)).toEqual({
      requeued: 0,
    });
  });

  it("finds upgrades that are long overdue, for the sweep to retry", async () => {
    const id = (await upload()).res.body.id;
    await handle.pool.query(
      "update resumes set upgrade_at = now() - interval '1 hour' where id = $1",
      [id],
    );
    const overdue = await repo.overdueUpgrades(new Date(Date.now() - 30 * 60_000));
    expect(overdue).toContain(id);
    await repo.setUpgradeAt(id, null);
    expect(await repo.overdueUpgrades(new Date())).not.toContain(id);
  });

  it("skips a job whose resume was deleted before it ran", async () => {
    await expect(process(job("00000000-0000-4000-8000-000000000000"))).resolves.toEqual({
      status: "skipped",
    });
  });
});
