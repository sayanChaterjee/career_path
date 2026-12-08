ALTER TABLE "plans" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "message" text;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_parent_id_plans_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plans_parent_idx" ON "plans" USING btree ("parent_id");