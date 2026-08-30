CREATE TYPE "public"."chat_message_status" AS ENUM('visible', 'removed');--> statement-breakpoint
ALTER TYPE "public"."news_report_action" ADD VALUE 'content_removed';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'chat';--> statement-breakpoint
CREATE TABLE "chat_group_members" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chat_group_members_group_user_key" UNIQUE("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "chat_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"title" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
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
CREATE TABLE "news_replies" (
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
ALTER TABLE "news_reports" RENAME COLUMN "news_id" TO "target_id";--> statement-breakpoint
ALTER TABLE "news_reports" DROP CONSTRAINT "news_reports_news_reporter_key";--> statement-breakpoint
ALTER TABLE "news_reports" ADD COLUMN "target_type" text DEFAULT 'news' NOT NULL;--> statement-breakpoint
CREATE INDEX "chat_group_members_user_idx" ON "chat_group_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "chat_messages_group_created_idx" ON "chat_messages" USING btree ("group_id","created_at");--> statement-breakpoint
CREATE INDEX "news_replies_news_created_idx" ON "news_replies" USING btree ("news_id","created_at");--> statement-breakpoint
ALTER TABLE "news_reports" ADD CONSTRAINT "news_reports_target_reporter_key" UNIQUE("target_type","target_id","reporter_id");