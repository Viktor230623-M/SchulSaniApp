-- Read-only preflight. Changes nothing; prints what the operator records
-- before 10_reconcile.sql runs. Safe to run against production at any time.
\set ON_ERROR_STOP on
\pset footer off
BEGIN READ ONLY;

\echo '== server, role, owner of public.users (must match current_user)'
SELECT current_setting('server_version') AS pg, current_user,
       (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'users') AS users_owner;

\echo '== migration history (tags resolved by hash; expect 30 rows, last three = production branch)'
SELECT id, created_at,
  CASE
    WHEN hash = 'f8cfb08caf885f15d9bf646626336f1a5caf5e87f4e6ed1db6ced3b8c0cd5269' THEN '0026_gauntlet_crash_reports'
    WHEN hash = '86539ac9e13467a0daa1b62d67211592d466244c59e921e279029b2fe4985d73' THEN '0027_glamorous_lilandra (prod branch)'
    WHEN hash = '3779f3d4fd1eeb99b804ae1773e36512fdc95dacf5ca72c6d3ff1ed088472c90' THEN '0028_nifty_vindicator (prod branch)'
    WHEN hash = '2093b45c6f1bd1200353b30474f8b93c6c37931fb133433bb38d546f9fbffe8f' THEN '0029_nostalgic_mandroid (prod branch)'
    WHEN hash ~ '^[0-9a-f]{64}$' THEN left(hash, 16) ELSE hash END AS tag
FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 5;
SELECT count(*) AS history_rows FROM drizzle.__drizzle_migrations;

\echo '== V2 objects (all must be false)'
SELECT to_regclass('public.incident_addenda') IS NOT NULL AS has_incident_addenda,
       to_regclass('public.report_discard_log') IS NOT NULL AS has_report_discard_log,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_owner') AS has_is_owner;

\echo '== chat/news shape (expect the post-0029 columns)'
SELECT table_name, string_agg(column_name, ',' ORDER BY ordinal_position) AS columns
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('news_reports', 'user_blocks', 'chat_groups', 'chat_group_members', 'chat_messages', 'news_replies')
GROUP BY table_name ORDER BY table_name;

\echo '== rows that must survive (record these numbers)'
SELECT 'news_reports' AS t, count(*) FROM news_reports
UNION ALL SELECT 'user_blocks', count(*) FROM user_blocks
UNION ALL SELECT 'chat_groups', count(*) FROM chat_groups
UNION ALL SELECT 'chat_group_members', count(*) FROM chat_group_members
UNION ALL SELECT 'chat_messages', count(*) FROM chat_messages
UNION ALL SELECT 'news_replies', count(*) FROM news_replies
UNION ALL SELECT 'notifications_chat', count(*) FROM notifications WHERE type = 'chat'
UNION ALL SELECT 'missions', count(*) FROM missions
UNION ALL SELECT 'missions_legacy_patient', count(*) FROM missions WHERE coalesce(patient_info, '') <> '' OR coalesce(notes, '') <> ''
UNION ALL SELECT 'incident_reports_' || status, count(*) FROM incident_reports GROUP BY status;

\echo '== V2 role migration inputs'
SELECT role::text, count(*) FROM users GROUP BY 1 ORDER BY 1;
SELECT coalesce(school_id, '(global)') AS school, count(*) AS role_rows FROM roles GROUP BY 1 ORDER BY 1;
\echo '-- accounts whose role key has no role row in their school and is not a known legacy key (must be 0, or 0028 leaves them without rights and 10_reconcile aborts)'
SELECT count(*) AS orphan_role_accounts FROM users u
WHERE u.school_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.key = u.role::text AND (r.school_id = u.school_id OR r.school_id IS NULL))
  AND u.role::text NOT IN ('owner', 'admin', 'sanitaeter_leitung_admin', 'sanitaeter_leitung', 'teacher', 'sanitaeter');

\echo '== sessions on this database (stop sani-backend before applying)'
SELECT application_name, state, count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() GROUP BY 1, 2;

ROLLBACK;
