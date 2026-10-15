-- Read-only verification after 10_reconcile.sql committed. Compare the
-- survivor counts with the numbers recorded from 00_preflight.sql.
\set ON_ERROR_STOP on
\pset footer off
BEGIN READ ONLY;

\echo '== history: 36 rows, newest 0032_chat_news_carry (created_at 1792070890000)'
SELECT count(*) AS history_rows, max(created_at) AS newest FROM drizzle.__drizzle_migrations;
SELECT id, left(hash, 16) AS hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 7;

\echo '== V2 schema present (all true)'
SELECT to_regclass('public.incident_addenda') IS NOT NULL AS incident_addenda,
       to_regclass('public.report_discard_log') IS NOT NULL AS report_discard_log,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'is_owner') AS users_is_owner,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'missions' AND column_name = 'documentation_required') AS missions_documentation_required,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'incident_reports' AND column_name = 'documentation_required') AS reports_documentation_required,
       (SELECT is_nullable = 'NO' FROM information_schema.columns WHERE table_name = 'roles' AND column_name = 'school_id') AS roles_school_not_null,
       to_regtype('public.user_role') IS NULL AS user_role_enum_dropped;

\echo '== survivors (must equal the preflight numbers)'
SELECT 'news_reports' AS t, count(*) FROM news_reports
UNION ALL SELECT 'user_blocks', count(*) FROM user_blocks
UNION ALL SELECT 'chat_groups', count(*) FROM chat_groups
UNION ALL SELECT 'chat_group_members', count(*) FROM chat_group_members
UNION ALL SELECT 'chat_group_members_muted', count(*) FROM chat_group_members WHERE muted
UNION ALL SELECT 'chat_messages', count(*) FROM chat_messages
UNION ALL SELECT 'news_replies', count(*) FROM news_replies
UNION ALL SELECT 'notifications_chat', count(*) FROM notifications WHERE type = 'chat'
UNION ALL SELECT 'missions', count(*) FROM missions
UNION ALL SELECT 'missions_legacy_patient', count(*) FROM missions WHERE coalesce(patient_info, '') <> '' OR coalesce(notes, '') <> '';

\echo '== V2 roles per school'
SELECT school_id, string_agg(key || CASE WHEN template_key IS NOT NULL THEN '*' ELSE '' END || CASE WHEN is_active THEN '' ELSE '(inactive)' END, ', ' ORDER BY sort_order) AS roles
FROM roles GROUP BY school_id ORDER BY school_id;
SELECT school_id, role, count(*) AS accounts, count(*) FILTER (WHERE is_owner) AS owners FROM users GROUP BY 1, 2 ORDER BY 1, 2;
\echo '-- schools with accounts but no owner (review, not a failure)'
SELECT school_id FROM users WHERE school_id IS NOT NULL GROUP BY school_id HAVING NOT bool_or(is_owner);

\echo '== reports and missions after V2 backfill'
SELECT status, count(*), count(*) FILTER (WHERE documentation_required) AS protected FROM incident_reports GROUP BY status;
SELECT status, count(*), count(accepted_at) AS accepted_at, count(completed_at) AS completed_at, count(*) FILTER (WHERE documentation_required) AS documentation_required
FROM missions GROUP BY status ORDER BY status;

ROLLBACK;
