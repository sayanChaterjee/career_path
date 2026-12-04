CREATE TYPE "public"."extraction_mode" AS ENUM('llm', 'keyword', 'hybrid');--> statement-breakpoint
CREATE TYPE "public"."match_tier" AS ENUM('alias', 'trigram', 'vector', 'none');--> statement-breakpoint
CREATE TYPE "public"."mention_source" AS ENUM('llm', 'keyword');--> statement-breakpoint
CREATE TYPE "public"."resume_source_type" AS ENUM('pdf', 'docx', 'text');--> statement-breakpoint
CREATE TYPE "public"."resume_status" AS ENUM('queued', 'parsing', 'extracting', 'matching', 'succeeded', 'failed');--> statement-breakpoint
CREATE TABLE "resume_experiences" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "resume_experiences_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"resume_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"title" text NOT NULL,
	"organization" text,
	"start_date" text,
	"end_date" text,
	"is_current" boolean NOT NULL,
	"evidence" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_skills" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "resume_skills_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"resume_id" uuid NOT NULL,
	"skill_id" integer,
	"mention" text NOT NULL,
	"evidence" text NOT NULL,
	"evidence_start" integer,
	"section" text NOT NULL,
	"explicit" boolean NOT NULL,
	"source" "mention_source" NOT NULL,
	"match_tier" "match_tier" NOT NULL,
	"match_score" real NOT NULL,
	"confidence" real NOT NULL,
	CONSTRAINT "resume_skills_confidence_range" CHECK ("resume_skills"."confidence" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE "resumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_hash" text NOT NULL,
	"status" "resume_status" DEFAULT 'queued' NOT NULL,
	"source_type" "resume_source_type" NOT NULL,
	"sha256" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content" "bytea",
	"text" text,
	"page_count" smallint,
	"mode" "extraction_mode",
	"llm_provider" text,
	"llm_model" text,
	"usage" jsonb,
	"timings" jsonb,
	"stats" jsonb,
	"error_code" text,
	"error_message" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resume_experiences" ADD CONSTRAINT "resume_experiences_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_skills" ADD CONSTRAINT "resume_skills_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_skills" ADD CONSTRAINT "resume_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "resume_experiences_resume_pos_uq" ON "resume_experiences" USING btree ("resume_id","position");--> statement-breakpoint
CREATE INDEX "resume_skills_resume_idx" ON "resume_skills" USING btree ("resume_id");--> statement-breakpoint
CREATE UNIQUE INDEX "resume_skills_resume_skill_uq" ON "resume_skills" USING btree ("resume_id","skill_id") WHERE "resume_skills"."skill_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "resumes_owner_sha_uq" ON "resumes" USING btree ("owner_hash","sha256");--> statement-breakpoint
CREATE INDEX "resumes_owner_created_idx" ON "resumes" USING btree ("owner_hash","created_at");--> statement-breakpoint
CREATE INDEX "resumes_expires_idx" ON "resumes" USING btree ("expires_at");