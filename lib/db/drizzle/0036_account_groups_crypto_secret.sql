ALTER TYPE "public"."auth_token_kind" ADD VALUE 'account_selection';--> statement-breakpoint
CREATE TABLE "account_group_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"group_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"target_user_id" text NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_group_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "crypto_secret_configured_at" timestamp;--> statement-breakpoint
CREATE INDEX "account_group_audit_created_idx" ON "account_group_audit" USING btree ("created_at");
