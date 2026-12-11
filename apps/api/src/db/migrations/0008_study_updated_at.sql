ALTER TABLE "studies" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Studies saved before #279 have no record of their last change, so they start from their creation date.
UPDATE "studies" SET "updated_at" = "created_at";
