ALTER TABLE "school_exports" ADD COLUMN "report_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "school_exports" ADD COLUMN "addendum_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
UPDATE incident_reports SET submitted_at = created_at WHERE status = 'submitted' AND submitted_at IS NULL;--> statement-breakpoint
UPDATE school_exports AS e
SET report_ids = COALESCE((
  SELECT array_agg(r.id ORDER BY r.created_at, r.id)
  FROM incident_reports AS r
  WHERE r.school_id = e.school_id
    AND r.status = 'submitted'
    AND (e.from_at IS NULL OR r.created_at >= e.from_at)
    AND r.created_at <= e.to_at
), ARRAY[]::text[])
WHERE e.status = 'ready';--> statement-breakpoint
UPDATE school_exports AS e
SET addendum_ids = COALESCE((
  SELECT array_agg(a.id ORDER BY a.created_at, a.id)
  FROM incident_addenda AS a
  WHERE a.report_id = ANY(e.report_ids)
), ARRAY[]::uuid[])
WHERE e.status = 'ready';
