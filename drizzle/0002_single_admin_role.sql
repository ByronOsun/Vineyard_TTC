ALTER TABLE "admin_users" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
-- One role (owner decision 2026-12-11): every existing administrator becomes "admin" before the new type applies.
UPDATE "admin_users" SET "role" = 'admin';--> statement-breakpoint
DROP TYPE "public"."admin_role";--> statement-breakpoint
CREATE TYPE "public"."admin_role" AS ENUM('admin');--> statement-breakpoint
ALTER TABLE "admin_users" ALTER COLUMN "role" SET DATA TYPE "public"."admin_role" USING "role"::"public"."admin_role";