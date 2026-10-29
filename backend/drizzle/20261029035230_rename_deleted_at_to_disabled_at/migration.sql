-- Accounts are now disabled (and can be enabled again) instead of deleted
ALTER TABLE "users" RENAME COLUMN "deleted_at" TO "disabled_at";
