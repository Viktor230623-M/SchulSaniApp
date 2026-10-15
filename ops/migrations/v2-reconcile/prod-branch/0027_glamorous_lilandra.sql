CREATE TYPE "public"."news_report_action" AS ENUM('none', 'news_rejected');--> statement-breakpoint
CREATE TYPE "public"."news_report_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TABLE "news_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"news_id" text NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" "news_report_status" DEFAULT 'open' NOT NULL,
	"resolved_by_id" text,
	"resolved_action" "news_report_action",
	"created_at" timestamp DEFAULT now() NOT NULL,
	"resolved_at" timestamp,
	CONSTRAINT "news_reports_news_reporter_key" UNIQUE("news_id","reporter_id")
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"blocker_id" text NOT NULL,
	"blocked_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_blocker_blocked_key" UNIQUE("blocker_id","blocked_id")
);
--> statement-breakpoint
CREATE INDEX "news_reports_school_status_idx" ON "news_reports" USING btree ("school_id","status");--> statement-breakpoint
CREATE INDEX "user_blocks_blocker_idx" ON "user_blocks" USING btree ("blocker_id");