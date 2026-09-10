CREATE TABLE "incident_addenda" (
	"id" uuid PRIMARY KEY NOT NULL,
	"report_id" text NOT NULL,
	"author_id" text NOT NULL,
	"content_encrypted" text NOT NULL,
	"content_key_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_addenda" ADD CONSTRAINT "incident_addenda_report_id_incident_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."incident_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "incident_addenda_report_created_author_key" ON "incident_addenda" USING btree ("report_id","created_at","author_id");