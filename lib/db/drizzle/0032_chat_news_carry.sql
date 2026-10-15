-- Chat und Meldungen aus dem Produktionszweig (ui/apple-grade, 0027_glamorous_lilandra,
-- 0028_nifty_vindicator, 0029_nostalgic_mandroid) in die Hauptlinie uebernehmen.
-- Endzustand jener drei Migrationen in einem Schritt, idempotent: Auf Produktion
-- existiert alles schon und nichts aendert sich, auf frischen Datenbanken und
-- review entsteht dieselbe Form. Keine Fremdschluessel, wie im Original.
DO $$ BEGIN
  CREATE TYPE "public"."news_report_action" AS ENUM('none', 'news_rejected', 'content_removed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."news_report_status" AS ENUM('open', 'resolved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."chat_message_status" AS ENUM('visible', 'removed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
ALTER TYPE "public"."news_report_action" ADD VALUE IF NOT EXISTS 'content_removed';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'chat';--> statement-breakpoint
-- Spaltenreihenfolge wie auf Produktion (target_id war news_id, target_type kam spaeter).
CREATE TABLE IF NOT EXISTS "news_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"target_id" text NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" "news_report_status" DEFAULT 'open' NOT NULL,
	"resolved_by_id" text,
	"resolved_action" "news_report_action",
	"created_at" timestamp DEFAULT now() NOT NULL,
	"resolved_at" timestamp,
	"target_type" text DEFAULT 'news' NOT NULL,
	CONSTRAINT "news_reports_target_reporter_key" UNIQUE("target_type","target_id","reporter_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_blocks" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"blocker_id" text NOT NULL,
	"blocked_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_blocker_blocked_key" UNIQUE("blocker_id","blocked_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_group_members" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chat_group_members_group_user_key" UNIQUE("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"title" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"group_id" text NOT NULL,
	"author_id" text NOT NULL,
	"author_name" text,
	"content" text NOT NULL,
	"status" "chat_message_status" DEFAULT 'visible' NOT NULL,
	"removed_by_id" text,
	"removed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "news_replies" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"news_id" text NOT NULL,
	"author_id" text NOT NULL,
	"author_name" text,
	"content" text NOT NULL,
	"status" "chat_message_status" DEFAULT 'visible' NOT NULL,
	"removed_by_id" text,
	"removed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Zwischenstand nach 0028 (muted fehlt) ebenfalls abdecken.
ALTER TABLE "chat_group_members" ADD COLUMN IF NOT EXISTS "muted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "news_reports_school_status_idx" ON "news_reports" USING btree ("school_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_blocks_blocker_idx" ON "user_blocks" USING btree ("blocker_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_group_members_user_idx" ON "chat_group_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_messages_group_created_idx" ON "chat_messages" USING btree ("group_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "news_replies_news_created_idx" ON "news_replies" USING btree ("news_id","created_at");
