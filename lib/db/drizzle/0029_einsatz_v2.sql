-- Einsatz V2 (docs/product/SCHULSANIAPP_V2_SIMPLIFICATION.md, Abschnitt 4).
-- Nur additiv: patient_info, notes und translations_json bleiben unveraendert
-- stehen (Entscheidung D2: erst stoppen, dann uebernehmen, pruefen, spaeter loeschen).
ALTER TABLE "missions" ADD COLUMN "accepted_at" timestamp;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "arrived_at" timestamp;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "completed_by" text;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "documentation_required" boolean;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "close_reason" text;--> statement-breakpoint
CREATE INDEX "incident_reports_mission_idx" ON "incident_reports" USING btree ("mission_id");--> statement-breakpoint
CREATE INDEX "missions_school_requested_idx" ON "missions" USING btree ("school_id","requested_at");--> statement-breakpoint
ALTER TABLE "missions" ADD CONSTRAINT "missions_close_reason_check" CHECK ("missions"."close_reason" IS NULL OR ("missions"."close_reason" IN ('no_help_needed', 'false_alarm') AND "missions"."documentation_required" = false));;--> statement-breakpoint
-- Zeitpunkte aus dem Aktivitaetsprotokoll uebernehmen, soweit es sie kennt.
-- completed_by bleibt leer: das Protokoll nennt den Zugewiesenen, nicht wer abschloss.
UPDATE "missions" m SET "accepted_at" = l."at"
FROM (
  SELECT "mission_id", "school_id", min("created_at") AS "at" FROM "mission_activity_log"
  WHERE "action" = 'accepted' AND "mission_id" IS NOT NULL GROUP BY "mission_id", "school_id"
) l
WHERE l."mission_id" = m."id" AND l."school_id" = m."school_id"
  AND m."status" IN ('accepted', 'completed', 'archived') AND m."assigned_paramedic_id" IS NOT NULL;--> statement-breakpoint
UPDATE "missions" m SET "completed_at" = l."at"
FROM (
  SELECT "mission_id", "school_id", min("created_at") AS "at" FROM "mission_activity_log"
  WHERE "action" = 'completed' AND "mission_id" IS NOT NULL GROUP BY "mission_id", "school_id"
) l
WHERE l."mission_id" = m."id" AND l."school_id" = m."school_id" AND m."status" = 'completed';--> statement-breakpoint
-- Ein abgeschlossener Einsatz mit Protokoll war nachweislich ein Erste-Hilfe-Fall.
UPDATE "missions" m SET "documentation_required" = true
WHERE m."status" = 'completed' AND EXISTS (
  SELECT 1 FROM "incident_reports" r WHERE r."mission_id" = m."id" AND r."school_id" = m."school_id"
);
