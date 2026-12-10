import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { skills } from "./taxonomy";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const resumeStatus = pgEnum("resume_status", [
  "queued",
  "parsing",
  "extracting",
  "matching",
  "succeeded",
  "failed",
]);

export const resumeSourceType = pgEnum("resume_source_type", ["pdf", "docx", "text"]);

export const extractionMode = pgEnum("extraction_mode", ["llm", "keyword", "hybrid"]);

export const mentionSource = pgEnum("mention_source", ["llm", "keyword"]);

export const matchTier = pgEnum("match_tier", ["alias", "trigram", "vector", "none"]);

export type ResumeStats = {
  mentions: number;
  droppedNoEvidence: number;
  matched: { alias: number; trigram: number; vector: number };
  unmatched: number;
  truncated: boolean;
  redactions: number;
  degraded: boolean;
};

export type ResumeUsage = { inputTokens: number; outputTokens: number };

export const resumes = pgTable(
  "resumes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerHash: text("owner_hash").notNull(),
    status: resumeStatus("status").notNull().default("queued"),
    sourceType: resumeSourceType("source_type").notNull(),
    sha256: text("sha256").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    content: bytea("content"),
    text: text("text"),
    pageCount: smallint("page_count"),
    mode: extractionMode("mode"),
    llmProvider: text("llm_provider"),
    llmModel: text("llm_model"),
    usage: jsonb("usage").$type<ResumeUsage>(),
    timings: jsonb("timings").$type<Record<string, number>>(),
    stats: jsonb("stats").$type<ResumeStats>(),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    attempts: smallint("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    upgradeAt: timestamp("upgrade_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("resumes_owner_sha_uq").on(t.ownerHash, t.sha256),
    index("resumes_owner_created_idx").on(t.ownerHash, t.createdAt),
    index("resumes_expires_idx").on(t.expiresAt),
  ],
);

export const resumeSkills = pgTable(
  "resume_skills",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    resumeId: uuid("resume_id")
      .notNull()
      .references(() => resumes.id, { onDelete: "cascade" }),
    skillId: integer("skill_id").references(() => skills.id),
    mention: text("mention").notNull(),
    evidence: text("evidence").notNull(),
    evidenceStart: integer("evidence_start"),
    section: text("section").notNull(),
    explicit: boolean("explicit").notNull(),
    source: mentionSource("source").notNull(),
    matchTier: matchTier("match_tier").notNull(),
    matchScore: real("match_score").notNull(),
    confidence: real("confidence").notNull(),
  },
  (t) => [
    index("resume_skills_resume_idx").on(t.resumeId),
    uniqueIndex("resume_skills_resume_skill_uq")
      .on(t.resumeId, t.skillId)
      .where(sql`${t.skillId} is not null`),
    check("resume_skills_confidence_range", sql`${t.confidence} between 0 and 1`),
  ],
);

export const resumeExperiences = pgTable(
  "resume_experiences",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    resumeId: uuid("resume_id")
      .notNull()
      .references(() => resumes.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    title: text("title").notNull(),
    organization: text("organization"),
    startDate: text("start_date"),
    endDate: text("end_date"),
    isCurrent: boolean("is_current").notNull(),
    evidence: text("evidence").notNull(),
  },
  (t) => [uniqueIndex("resume_experiences_resume_pos_uq").on(t.resumeId, t.position)],
);
