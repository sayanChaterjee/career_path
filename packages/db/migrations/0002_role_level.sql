ALTER TABLE "roles" ADD COLUMN "level" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_level_range" CHECK ("roles"."level" between 1 and 4);