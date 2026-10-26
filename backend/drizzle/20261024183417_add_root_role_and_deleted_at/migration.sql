ALTER TYPE "user_role" ADD VALUE 'root';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;