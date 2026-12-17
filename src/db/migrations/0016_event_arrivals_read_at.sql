ALTER TABLE "event_arrivals" ADD COLUMN "read_at" timestamp with time zone;--> statement-breakpoint
UPDATE "event_arrivals" SET "read_at" = "arrived_at" WHERE "arrived_at" <= (SELECT "last_synced_at" FROM "sync_status" WHERE "scope" = 'activity-seen');--> statement-breakpoint
DELETE FROM "sync_status" WHERE "scope" = 'activity-seen';
