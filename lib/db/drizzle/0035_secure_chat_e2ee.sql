CREATE TABLE "chat_group_key_wraps" (
	"school_id" text NOT NULL,
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"key_version" integer NOT NULL,
	"wrapped_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chat_group_key_wraps_group_id_user_id_key_version_pk" PRIMARY KEY("group_id","user_id","key_version")
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ALTER COLUMN "content" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_groups" ADD COLUMN "key_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "encrypted_content" text;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "key_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_group_key_wraps" ADD CONSTRAINT "chat_group_key_wraps_group_id_chat_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."chat_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_group_key_wraps" ADD CONSTRAINT "chat_group_key_wraps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_group_key_wraps_school_user_idx" ON "chat_group_key_wraps" USING btree ("school_id","user_id");--> statement-breakpoint
CREATE INDEX "chat_messages_group_version_created_idx" ON "chat_messages" USING btree ("group_id","key_version","created_at");