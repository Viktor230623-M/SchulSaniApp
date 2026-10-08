-- Bericht V2 (docs/product/INCIDENT_REPORT_V2.md, Abschnitte 2 und 8).
CREATE TABLE "report_discard_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"report_id" text NOT NULL,
	"mission_id" text,
	"actor_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_reports" ADD COLUMN "documentation_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incident_reports" ADD COLUMN "documentation_required_at" timestamp;--> statement-breakpoint
ALTER TABLE "incident_reports" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
ALTER TABLE "incident_reports" ADD COLUMN "archived_by" text;--> statement-breakpoint
ALTER TABLE "school_settings" ADD COLUMN "report_vitals" text[] DEFAULT ARRAY['pulse', 'respRate', 'spo2', 'bloodPressure', 'temperature']::text[] NOT NULL;--> statement-breakpoint
-- Entscheidung D1: Eingereichte Berichte sind immer Dokumentation. Jeder zum
-- Zeitpunkt der Migration vorhandene Entwurf wird ebenfalls geschuetzt: der
-- Server kann verlassene Eingaben nicht von echten Ereignissen unterscheiden,
-- und es gibt nur Entwuerfe der letzten 30 Tage. Die Leitung sichtet sie.
UPDATE "incident_reports" SET "documentation_required" = true, "documentation_required_at" = now();--> statement-breakpoint
CREATE INDEX "report_discard_log_created_idx" ON "report_discard_log" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_archive_check" CHECK ("incident_reports"."archived_at" IS NULL OR "incident_reports"."status" = 'submitted');--> statement-breakpoint
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_record_check" CHECK ("incident_reports"."status" <> 'submitted' OR "incident_reports"."documentation_required");