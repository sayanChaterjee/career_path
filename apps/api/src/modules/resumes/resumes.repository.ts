import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import {
  resumeExperiences,
  resumes,
  resumeSkills,
  skills,
  type Database,
  type ResumeStats,
} from "@careerpath/db";
import type { ResumeStatus, ResumeView } from "@careerpath/contracts";
import type { PipelineResult } from "./extraction/pipeline";
import type { SourceType } from "./extraction/parse";

export type NewResume = {
  ownerHash: string;
  sourceType: SourceType;
  sha256: string;
  sizeBytes: number;
  content: Buffer | null;
  text: string | null;
  expiresAt: Date;
};

export function createResumeRepository(db: Database) {
  return {
    async findByOwnerSha(ownerHash: string, sha256: string) {
      const [row] = await db
        .select({ id: resumes.id, status: resumes.status })
        .from(resumes)
        .where(and(eq(resumes.ownerHash, ownerHash), eq(resumes.sha256, sha256)));
      return row;
    },

    async insert(input: NewResume) {
      const [row] = await db
        .insert(resumes)
        .values(input)
        .onConflictDoNothing({ target: [resumes.ownerHash, resumes.sha256] })
        .returning({ id: resumes.id, status: resumes.status });
      return row;
    },

    async resetForRetry(id: string, input: Pick<NewResume, "content" | "text" | "expiresAt">) {
      await db
        .update(resumes)
        .set({
          ...input,
          status: "queued",
          errorCode: null,
          errorMessage: null,
          attempts: 0,
          completedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(resumes.id, id));
    },

    async listForOwner(ownerHash: string, limit = 20) {
      return db
        .select({ id: resumes.id, status: resumes.status, createdAt: resumes.createdAt })
        .from(resumes)
        .where(eq(resumes.ownerHash, ownerHash))
        .orderBy(desc(resumes.createdAt))
        .limit(limit);
    },

    async statusForOwner(id: string, ownerHash: string) {
      const [row] = await db
        .select({
          id: resumes.id,
          status: resumes.status,
          errorCode: resumes.errorCode,
          errorMessage: resumes.errorMessage,
        })
        .from(resumes)
        .where(and(eq(resumes.id, id), eq(resumes.ownerHash, ownerHash)));
      return row;
    },

    async viewForOwner(id: string, ownerHash: string): Promise<ResumeView | undefined> {
      const [row] = await db
        .select()
        .from(resumes)
        .where(and(eq(resumes.id, id), eq(resumes.ownerHash, ownerHash)));
      if (!row) return undefined;

      const skillRows = await db
        .select({
          skillId: resumeSkills.skillId,
          label: skills.label,
          kind: skills.kind,
          mention: resumeSkills.mention,
          evidence: resumeSkills.evidence,
          evidenceStart: resumeSkills.evidenceStart,
          section: resumeSkills.section,
          explicit: resumeSkills.explicit,
          source: resumeSkills.source,
          matchTier: resumeSkills.matchTier,
          confidence: resumeSkills.confidence,
        })
        .from(resumeSkills)
        .leftJoin(skills, eq(skills.id, resumeSkills.skillId))
        .where(eq(resumeSkills.resumeId, id))
        .orderBy(desc(resumeSkills.confidence), asc(resumeSkills.id));

      const experienceRows = await db
        .select({
          position: resumeExperiences.position,
          title: resumeExperiences.title,
          organization: resumeExperiences.organization,
          startDate: resumeExperiences.startDate,
          endDate: resumeExperiences.endDate,
          isCurrent: resumeExperiences.isCurrent,
        })
        .from(resumeExperiences)
        .where(eq(resumeExperiences.resumeId, id))
        .orderBy(asc(resumeExperiences.position));

      return {
        id: row.id,
        status: row.status,
        sourceType: row.sourceType,
        mode: row.mode,
        degraded: row.stats?.degraded ?? false,
        upgradeAt: row.upgradeAt?.toISOString() ?? null,
        error: row.errorCode ? { code: row.errorCode, message: row.errorMessage ?? "" } : null,
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt?.toISOString() ?? null,
        expiresAt: row.expiresAt.toISOString(),
        skills: skillRows.filter((s) => s.skillId !== null),
        unmatched: skillRows.filter((s) => s.skillId === null),
        experiences: experienceRows,
      };
    },

    async deleteForOwner(id: string, ownerHash: string) {
      const deleted = await db
        .delete(resumes)
        .where(and(eq(resumes.id, id), eq(resumes.ownerHash, ownerHash)))
        .returning({ id: resumes.id });
      return deleted.length > 0;
    },

    async loadForProcessing(id: string) {
      const [row] = await db
        .select({
          id: resumes.id,
          ownerHash: resumes.ownerHash,
          status: resumes.status,
          sourceType: resumes.sourceType,
          content: resumes.content,
          text: resumes.text,
          stats: resumes.stats,
        })
        .from(resumes)
        .where(eq(resumes.id, id));
      return row;
    },

    async setStatus(id: string, status: ResumeStatus, attempts?: number) {
      await db
        .update(resumes)
        .set({ status, updatedAt: new Date(), ...(attempts === undefined ? {} : { attempts }) })
        .where(eq(resumes.id, id));
    },

    async saveText(
      id: string,
      text: string,
      pageCount: number | null,
      stats: Pick<ResumeStats, "truncated" | "redactions">,
    ) {
      await db
        .update(resumes)
        .set({
          text,
          pageCount,
          content: null,
          stats: sql`coalesce(${resumes.stats}, '{}'::jsonb) || ${JSON.stringify(stats)}::jsonb`,
          updatedAt: new Date(),
        })
        .where(eq(resumes.id, id));
    },

    async saveResult(id: string, result: PipelineResult) {
      await db.transaction(async (tx) => {
        await tx.delete(resumeSkills).where(eq(resumeSkills.resumeId, id));
        await tx.delete(resumeExperiences).where(eq(resumeExperiences.resumeId, id));
        if (result.skills.length > 0) {
          await tx.insert(resumeSkills).values(
            result.skills.map((s) => ({
              resumeId: id,
              skillId: s.skillId,
              mention: s.mention,
              evidence: s.evidence,
              evidenceStart: s.evidenceStart,
              section: s.section,
              explicit: s.explicit,
              source: s.source,
              matchTier: s.matchTier,
              matchScore: s.matchScore,
              confidence: s.confidence,
            })),
          );
        }
        if (result.experiences.length > 0) {
          await tx
            .insert(resumeExperiences)
            .values(result.experiences.map((e) => ({ resumeId: id, ...e })));
        }
        await tx
          .update(resumes)
          .set({
            status: "succeeded",
            mode: result.mode,
            llmProvider: result.llm?.provider ?? null,
            llmModel: result.llm?.model ?? null,
            usage: result.llm?.usage ?? null,
            timings: result.timings,
            stats: result.stats,
            errorCode: null,
            errorMessage: null,
            upgradeAt: null,
            completedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(resumes.id, id));
      });
    },

    async overdueUpgrades(before: Date) {
      const rows = await db
        .select({ id: resumes.id })
        .from(resumes)
        .where(lt(resumes.upgradeAt, before))
        .limit(50);
      return rows.map((r) => r.id);
    },

    async setUpgradeAt(id: string, at: Date | null) {
      await db.update(resumes).set({ upgradeAt: at }).where(eq(resumes.id, id));
    },

    async markFailed(id: string, code: string, message: string) {
      await db
        .update(resumes)
        .set({
          status: "failed",
          errorCode: code,
          errorMessage: message.slice(0, 500),
          content: null,
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(resumes.id, id));
    },

    async findStuck(olderThanMs: number, now = new Date()) {
      const rows = await db
        .select({ id: resumes.id })
        .from(resumes)
        .where(
          and(
            inArray(resumes.status, ["queued", "parsing", "extracting", "matching"]),
            lt(resumes.updatedAt, new Date(now.getTime() - olderThanMs)),
          ),
        )
        .limit(100);
      return rows.map((r) => r.id);
    },

    async touch(id: string) {
      await db.update(resumes).set({ updatedAt: new Date() }).where(eq(resumes.id, id));
    },

    async deleteExpired(now = new Date()) {
      const deleted = await db
        .delete(resumes)
        .where(lt(resumes.expiresAt, now))
        .returning({ id: resumes.id });
      return deleted.length;
    },
  };
}

export type ResumeRepository = ReturnType<typeof createResumeRepository>;
