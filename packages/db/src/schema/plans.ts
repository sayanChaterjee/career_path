import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { resumes } from "./resumes";

export const planStatus = pgEnum("plan_status", ["queued", "running", "succeeded", "failed"]);

export const planMode = pgEnum("plan_mode", ["agent", "oneshot", "baseline", "draft"]);

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resumeId: uuid("resume_id")
      .notNull()
      .references(() => resumes.id, { onDelete: "cascade" }),
    ownerHash: text("owner_hash").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => plans.id, { onDelete: "cascade" }),
    message: text("message"),
    status: planStatus("status").notNull().default("queued"),
    step: text("step"),
    mode: planMode("mode").notNull(),
    degraded: boolean("degraded").notNull().default(false),
    fromRole: text("from_role"),
    targetRole: text("target_role").notNull(),
    weeks: smallint("weeks").notNull(),
    hoursPerWeek: smallint("hours_per_week").notNull(),
    seniority: jsonb("seniority"),
    plan: jsonb("plan"),
    issues: jsonb("issues")
      .notNull()
      .default(sql`'[]'::jsonb`),
    usage: jsonb("usage"),
    trace: jsonb("trace"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    upgradeAt: timestamp("upgrade_at", { withTimezone: true }),
  },
  (t) => [
    index("plans_resume_idx").on(t.resumeId, t.createdAt),
    index("plans_parent_idx").on(t.parentId),
    check("plans_weeks_range", sql`${t.weeks} between 2 and 26`),
    check("plans_hours_range", sql`${t.hoursPerWeek} between 2 and 40`),
  ],
);
