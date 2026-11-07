-- The migrator executes each migration in one transaction. Block device-token
-- writes until ambiguous rows are removed and the unique index is installed.
LOCK TABLE "device_tokens" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint

-- A token registered to more than one account in a school has no trustworthy
-- owner. Remove every copy so neither account receives pushes until re-registering.
DELETE FROM "device_tokens" AS token_row
USING (
  SELECT "school_id", "token"
  FROM "device_tokens"
  GROUP BY "school_id", "token"
  HAVING COUNT(DISTINCT "user_id") > 1
) AS ambiguous
WHERE token_row."school_id" = ambiguous."school_id"
  AND token_row."token" = ambiguous."token";--> statement-breakpoint

-- Keep one same-owner copy deterministically, preferring the earliest
-- registration timestamp and then the lexicographically smallest id.
WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "school_id", "token"
    ORDER BY "created_at" ASC NULLS LAST, "id" ASC
  ) AS duplicate_rank
  FROM "device_tokens"
)
DELETE FROM "device_tokens" AS token_row
USING ranked
WHERE token_row."id" = ranked."id"
  AND ranked.duplicate_rank > 1;--> statement-breakpoint

-- Index a fixed-size fingerprint because web subscription strings can be long.
CREATE UNIQUE INDEX "device_tokens_school_token_key"
  ON "device_tokens" USING btree ("school_id", md5("token"));
