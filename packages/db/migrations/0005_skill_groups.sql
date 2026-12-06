CREATE TABLE "skill_broader" (
	"skill_id" integer NOT NULL,
	"broader_id" integer NOT NULL,
	CONSTRAINT "skill_broader_skill_id_broader_id_pk" PRIMARY KEY("skill_id","broader_id"),
	CONSTRAINT "skill_broader_no_self_loop" CHECK ("skill_broader"."skill_id" <> "skill_broader"."broader_id")
);
--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN "substitution_group" text;--> statement-breakpoint
ALTER TABLE "skill_broader" ADD CONSTRAINT "skill_broader_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_broader" ADD CONSTRAINT "skill_broader_broader_id_skills_id_fk" FOREIGN KEY ("broader_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "skill_broader_broader_idx" ON "skill_broader" USING btree ("broader_id");