ALTER TABLE "chat_groups" ADD COLUMN "conversation_type" text DEFAULT 'group' NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_groups" ADD COLUMN "direct_pair_key" text;--> statement-breakpoint
ALTER TABLE "chat_groups" ADD CONSTRAINT "chat_groups_conversation_type_check" CHECK (("conversation_type" = 'group' AND "direct_pair_key" IS NULL) OR ("conversation_type" = 'direct' AND "direct_pair_key" IS NOT NULL));--> statement-breakpoint
CREATE UNIQUE INDEX "chat_groups_direct_pair_key_idx" ON "chat_groups" USING btree ("direct_pair_key") WHERE "direct_pair_key" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "chat_message_reads" (
	"id" text PRIMARY KEY NOT NULL,
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chat_message_reads_message_id_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE,
	CONSTRAINT "chat_message_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);--> statement-breakpoint
CREATE UNIQUE INDEX "chat_message_reads_message_user_key" ON "chat_message_reads" USING btree ("message_id", "user_id");--> statement-breakpoint
CREATE INDEX "chat_message_reads_user_idx" ON "chat_message_reads" USING btree ("user_id");
