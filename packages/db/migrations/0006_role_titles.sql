CREATE TABLE "role_titles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "role_titles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"role_id" integer NOT NULL,
	"title" text NOT NULL,
	"title_normalized" text NOT NULL,
	"source" text NOT NULL,
	"embedding" vector(384),
	"embedding_model" text
);
--> statement-breakpoint
ALTER TABLE "role_titles" ADD CONSTRAINT "role_titles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "role_titles_role_title_uq" ON "role_titles" USING btree ("role_id","title_normalized");