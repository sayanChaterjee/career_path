CREATE TYPE "public"."alias_source" AS ENUM('label', 'esco_alt', 'esco_hidden', 'wikidata', 'onet', 'survey', 'manual');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."role_family" AS ENUM('engineering', 'data', 'infrastructure', 'security', 'quality', 'design_product', 'management');--> statement-breakpoint
CREATE TYPE "public"."skill_kind" AS ENUM('skill', 'knowledge', 'technology');--> statement-breakpoint
CREATE TYPE "public"."skill_relation" AS ENUM('essential', 'optional');--> statement-breakpoint
CREATE TABLE "data_imports" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "data_imports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"status" "import_status" DEFAULT 'running' NOT NULL,
	"sources" jsonb NOT NULL,
	"stats" jsonb,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "graph_versions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "graph_versions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"edge_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_skills" (
	"role_id" integer NOT NULL,
	"skill_id" integer NOT NULL,
	"relation" "skill_relation" NOT NULL,
	"importance" real NOT NULL,
	"sources" text[] NOT NULL,
	"evidence" jsonb NOT NULL,
	CONSTRAINT "role_skills_role_id_skill_id_pk" PRIMARY KEY("role_id","skill_id"),
	CONSTRAINT "role_skills_importance_range" CHECK ("role_skills"."importance" > 0 and "role_skills"."importance" <= 1)
);
--> statement-breakpoint
CREATE TABLE "role_transitions" (
	"from_role_id" integer NOT NULL,
	"to_role_id" integer NOT NULL,
	"strength" real NOT NULL,
	"sources" text[] NOT NULL,
	CONSTRAINT "role_transitions_from_role_id_to_role_id_pk" PRIMARY KEY("from_role_id","to_role_id"),
	CONSTRAINT "role_transitions_no_self_loop" CHECK ("role_transitions"."from_role_id" <> "role_transitions"."to_role_id"),
	CONSTRAINT "role_transitions_strength_range" CHECK ("role_transitions"."strength" > 0 and "role_transitions"."strength" <= 1)
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "roles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"family" "role_family" NOT NULL,
	"description" text NOT NULL,
	"is_entry_level" boolean DEFAULT false NOT NULL,
	"esco_occupation_uris" text[] NOT NULL,
	"onet_soc_codes" text[] NOT NULL,
	"survey_roles" text[] NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skill_aliases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "skill_aliases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"skill_id" integer NOT NULL,
	"alias" text NOT NULL,
	"alias_normalized" text NOT NULL,
	"source" "alias_source" NOT NULL,
	"confidence" real NOT NULL,
	CONSTRAINT "skill_aliases_confidence_range" CHECK ("skill_aliases"."confidence" > 0 and "skill_aliases"."confidence" <= 1)
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "skills_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_key" text NOT NULL,
	"label" text NOT NULL,
	"kind" "skill_kind" NOT NULL,
	"description" text,
	"esco_uri" text,
	"wikidata_id" text,
	"stackoverflow_tag" text,
	"reuse_level" text,
	"is_digital" boolean DEFAULT false NOT NULL,
	"embedding" vector(384),
	"embedding_model" text,
	"embedded_text" text,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_skills" ADD CONSTRAINT "role_skills_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_skills" ADD CONSTRAINT "role_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_transitions" ADD CONSTRAINT "role_transitions_from_role_id_roles_id_fk" FOREIGN KEY ("from_role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_transitions" ADD CONSTRAINT "role_transitions_to_role_id_roles_id_fk" FOREIGN KEY ("to_role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_aliases" ADD CONSTRAINT "skill_aliases_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "role_skills_skill_idx" ON "role_skills" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "role_transitions_to_idx" ON "role_transitions" USING btree ("to_role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_slug_uq" ON "roles" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "skill_aliases_skill_alias_uq" ON "skill_aliases" USING btree ("skill_id","alias_normalized");--> statement-breakpoint
CREATE INDEX "skill_aliases_normalized_idx" ON "skill_aliases" USING btree ("alias_normalized");--> statement-breakpoint
CREATE INDEX "skill_aliases_trgm_idx" ON "skill_aliases" USING gin ("alias_normalized" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "skills_source_key_uq" ON "skills" USING btree ("source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_esco_uri_uq" ON "skills" USING btree ("esco_uri");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_wikidata_id_uq" ON "skills" USING btree ("wikidata_id");--> statement-breakpoint
CREATE INDEX "skills_embedding_hnsw" ON "skills" USING hnsw ("embedding" vector_cosine_ops);