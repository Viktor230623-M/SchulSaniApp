CREATE TABLE IF NOT EXISTS "crash_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"app_version" text NOT NULL,
	"platform" text NOT NULL,
	"error_name" text NOT NULL,
	"error_message" text NOT NULL,
	"error_stack" text,
	"count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crash_reports_created_at_idx" ON "crash_reports" USING btree ("created_at");
