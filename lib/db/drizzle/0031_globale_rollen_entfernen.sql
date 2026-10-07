-- Ungebundene Rollenzeilen (school_id IS NULL) liest seit 0028 niemand mehr:
-- jede Schule hat eigene Kopien, die Vorlagen liegen im Code. Rollenrechte
-- haengen per Fremdschluessel mit ON DELETE CASCADE daran.
DELETE FROM "roles" WHERE "school_id" IS NULL;--> statement-breakpoint
ALTER TABLE "roles" ALTER COLUMN "school_id" SET NOT NULL;
