CREATE TYPE "public"."plan_mode" AS ENUM('agent', 'oneshot', 'baseline');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resume_id" uuid NOT NULL,
	"owner_hash" text NOT NULL,
	"status" "plan_status" DEFAULT 'queued' NOT NULL,
	"step" text,
	"mode" "plan_mode" NOT NULL,
	"degraded" boolean DEFAULT false NOT NULL,
	"from_role" text,
	"target_role" text NOT NULL,
	"weeks" smallint NOT NULL,
	"hours_per_week" smallint NOT NULL,
	"seniority" jsonb,
	"plan" jsonb,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"usage" jsonb,
	"trace" jsonb,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "plans_weeks_range" CHECK ("plans"."weeks" between 2 and 26),
	CONSTRAINT "plans_hours_range" CHECK ("plans"."hours_per_week" between 2 and 40)
);
--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plans_resume_idx" ON "plans" USING btree ("resume_id","created_at");