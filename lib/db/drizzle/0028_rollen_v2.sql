-- Rollen V2 (docs/product/ROLE_SYSTEM_V2.md, Abschnitt 9).
-- Grundsatz: Kein Konto gewinnt oder verliert still Rechte. Ausnahmen stehen
-- im Dokument (Sanitaeter darf alarmieren, notifications.view_all entfaellt).
ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'sanitaeter';--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "template_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DROP TYPE "public"."user_role";--> statement-breakpoint
-- 1. Jede Schule bekommt eigene Kopien der ungebundenen Rollen samt Rechten.
WITH "mandanten" AS (
  SELECT "id" AS "school_id" FROM "schools"
  UNION SELECT DISTINCT "school_id" FROM "users" WHERE "school_id" IS NOT NULL
  UNION SELECT DISTINCT "school_id" FROM "roles" WHERE "school_id" IS NOT NULL
), "kopiert" AS (
  INSERT INTO "roles" ("id", "school_id", "key", "display_name", "display_name_en", "color", "sort_order", "is_system", "is_active", "created_at", "updated_at")
  SELECT gen_random_uuid()::text, m."school_id", g."key", g."display_name", g."display_name_en", g."color", g."sort_order", g."is_system", true, now(), now()
  FROM "roles" g CROSS JOIN "mandanten" m
  WHERE g."school_id" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "roles" r WHERE r."school_id" = m."school_id" AND r."key" = g."key")
  RETURNING "id", "key"
)
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, k."id", gp."permission", now()
FROM "kopiert" k
JOIN "roles" g ON g."school_id" IS NULL AND g."key" = k."key"
JOIN "role_permissions" gp ON gp."role_id" = g."id";--> statement-breakpoint
-- 2. Installationen ohne Rollenzeilen (Rueckfall auf die Konstante im Code):
--    die Schluessel, die Nutzer tragen, mit den bisherigen Standardrechten anlegen.
WITH "alt" ("key", "display_name", "display_name_en", "color", "sort_order", "permissions") AS (VALUES
  ('owner', 'Eigentümer', 'Owner', '#0F766E', 10, ARRAY[
    'users.read_all','users.read_pending','users.approve','users.assign_role','users.delete','users.correct_profile',
    'news.moderate','news.publish_direct','loa.create','loa.moderate','loa.self_approve',
    'missions.create','missions.moderate','missions.view_all','missions.receive_alerts',
    'activity.view','notifications.view_all','reports.read_all','reports.see_patient_info','roster.manage','roles.manage']),
  ('admin', 'Administrator', 'Administrator', '#DC2626', 20, ARRAY[
    'users.read_all','users.read_pending','users.approve','users.assign_role','users.delete','users.correct_profile',
    'news.moderate','news.publish_direct','loa.create','loa.moderate',
    'missions.create','missions.moderate','missions.view_all',
    'activity.view','notifications.view_all','reports.read_all','reports.see_patient_info','roster.manage']),
  ('sanitaeter_leitung_admin', 'Sanitaeter Leitung Admin', 'Head Admin', '#2563EB', 30, ARRAY[
    'users.read_all','users.assign_role','loa.create','loa.moderate',
    'missions.create','missions.moderate','missions.view_all','missions.receive_alerts',
    'activity.view','notifications.view_all','reports.read_all','reports.see_patient_info','roster.manage']),
  ('sanitaeter_leitung', 'Sanitaeter Leitung', 'Head Paramedic', '#2563EB', 40, ARRAY[
    'loa.create','loa.moderate','roster.manage','missions.create','missions.moderate','missions.view_all','missions.receive_alerts',
    'activity.view','notifications.view_all','reports.read_all','reports.see_patient_info']),
  ('teacher', 'Lehrer', 'Teacher', '#EA580C', 50, ARRAY[
    'users.read_all','news.moderate','loa.create','loa.moderate','missions.create','missions.moderate','missions.view_all',
    'activity.view','reports.see_patient_info','roster.manage']),
  ('sanitaeter', 'Sanitaeter', 'Paramedic', '#16A34A', 60, ARRAY['loa.create','missions.receive_alerts'])
), "fehlend" AS (
  SELECT DISTINCT u."school_id", u."role" AS "key" FROM "users" u
  WHERE u."school_id" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "roles" r WHERE r."school_id" = u."school_id" AND r."key" = u."role")
), "angelegt" AS (
  INSERT INTO "roles" ("id", "school_id", "key", "display_name", "display_name_en", "color", "sort_order", "is_system", "is_active", "created_at", "updated_at")
  SELECT gen_random_uuid()::text, f."school_id", f."key", a."display_name", a."display_name_en", a."color", a."sort_order", true, true, now(), now()
  FROM "fehlend" f JOIN "alt" a ON a."key" = f."key"
  RETURNING "id", "key"
)
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, n."id", unnest(a."permissions"), now()
FROM "angelegt" n JOIN "alt" a ON a."key" = n."key";--> statement-breakpoint
-- 3. Bisher ungeprueftes Handeln wird ausdruecklich: Annehmen von Einsaetzen
--    und Berichteschreiben stand jedem Konto offen.
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, r."id", p."permission", now()
FROM "roles" r CROSS JOIN (VALUES ('missions.respond'), ('reports.write')) AS p ("permission")
WHERE r."school_id" IS NOT NULL
  AND r."key" IN ('owner', 'admin', 'sanitaeter_leitung_admin', 'sanitaeter_leitung', 'teacher', 'sanitaeter')
ON CONFLICT ("role_id", "permission") DO NOTHING;--> statement-breakpoint
-- Datenschutzanfragen hingen an users.read_all (Audit M2).
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, rp."role_id", 'privacy.manage', now()
FROM "role_permissions" rp JOIN "roles" r ON r."id" = rp."role_id"
WHERE rp."permission" = 'users.read_all' AND r."school_id" IS NOT NULL
ON CONFLICT ("role_id", "permission") DO NOTHING;--> statement-breakpoint
-- Schuleinstellungen bekommen, wer heute Export und Schluesselverwaltung bedient.
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, r."id", 'settings.manage', now()
FROM "roles" r
WHERE r."school_id" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "role_permissions" a WHERE a."role_id" = r."id" AND a."permission" = 'reports.read_all')
  AND EXISTS (SELECT 1 FROM "role_permissions" b WHERE b."role_id" = r."id" AND b."permission" = 'reports.see_patient_info')
ON CONFLICT ("role_id", "permission") DO NOTHING;--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "permission" = 'notifications.view_all';--> statement-breakpoint
-- 4. Vorlagen je Schule: Leitung und Lehrkraft neu, Sanitaeter wird die Vorlage.
WITH "mandanten" AS (
  SELECT "id" AS "school_id" FROM "schools"
  UNION SELECT DISTINCT "school_id" FROM "users" WHERE "school_id" IS NOT NULL
  UNION SELECT DISTINCT "school_id" FROM "roles" WHERE "school_id" IS NOT NULL
), "vorlagen" ("key", "display_name", "display_name_en", "color", "sort_order", "permissions") AS (VALUES
  ('leitung', 'Leitung', 'Lead', '#2563EB', 10, ARRAY[
    'missions.create','missions.respond','missions.receive_alerts','missions.view_all','missions.moderate',
    'reports.write','reports.read_all','reports.see_patient_info',
    'loa.create','loa.moderate','roster.manage','news.publish_direct','news.moderate',
    'users.read_all','users.read_pending','users.approve','users.assign_role','users.correct_profile','users.delete','roles.manage',
    'activity.view','settings.manage','privacy.manage']),
  ('sanitaeter', 'Sanitäter', 'First aider', '#16A34A', 20, ARRAY[
    'missions.create','missions.respond','missions.receive_alerts','reports.write','loa.create']),
  ('lehrkraft', 'Lehrkraft', 'Teacher', '#EA580C', 30, ARRAY['missions.create'])
), "neu" AS (
  INSERT INTO "roles" ("id", "school_id", "key", "display_name", "display_name_en", "color", "sort_order", "is_system", "is_active", "template_key", "created_at", "updated_at")
  SELECT gen_random_uuid()::text, m."school_id", v."key", v."display_name", v."display_name_en", v."color", v."sort_order", true, true, v."key", now(), now()
  FROM "mandanten" m CROSS JOIN "vorlagen" v
  WHERE NOT EXISTS (SELECT 1 FROM "roles" r WHERE r."school_id" = m."school_id" AND r."key" = v."key")
  RETURNING "id", "key"
)
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, n."id", unnest(v."permissions"), now()
FROM "neu" n JOIN "vorlagen" v ON v."key" = n."key";--> statement-breakpoint
UPDATE "roles" SET "template_key" = 'sanitaeter', "display_name" = 'Sanitäter', "display_name_en" = 'First aider',
  "is_system" = true, "sort_order" = 20, "updated_at" = now()
WHERE "school_id" IS NOT NULL AND "key" = 'sanitaeter';--> statement-breakpoint
INSERT INTO "role_permissions" ("id", "role_id", "permission", "created_at")
SELECT gen_random_uuid()::text, r."id", 'missions.create', now()
FROM "roles" r WHERE r."school_id" IS NOT NULL AND r."key" = 'sanitaeter'
ON CONFLICT ("role_id", "permission") DO NOTHING;--> statement-breakpoint
-- Altrollen bleiben mit ihren Rechten bestehen, sind aber keine Systemrollen
-- mehr: Die Leitung fuehrt sie in der Rollenansicht zusammen und loescht sie.
UPDATE "roles" SET "is_system" = false, "sort_order" = "sort_order" + 100, "updated_at" = now()
WHERE "school_id" IS NOT NULL AND "key" IN ('admin', 'sanitaeter_leitung_admin', 'sanitaeter_leitung', 'teacher');--> statement-breakpoint
-- 5. Eigentum wird ein Merkmal des Kontos; die Tagesrolle ist Leitung.
UPDATE "users" SET "is_owner" = true, "role" = 'leitung' WHERE "role" = 'owner';--> statement-breakpoint
DELETE FROM "roles" r WHERE r."school_id" IS NOT NULL AND r."key" = 'owner'
  AND NOT EXISTS (SELECT 1 FROM "users" u WHERE u."school_id" = r."school_id" AND u."role" = 'owner');
