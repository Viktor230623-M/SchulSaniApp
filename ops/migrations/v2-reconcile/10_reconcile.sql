-- Reconcile production (main 0000-0026 + ui/apple-grade 0027-0029) to main V2
-- (0027-0031) plus the chat/news carry migration 0032, in ONE transaction.
-- Run only through apply.sh: it passes the file paths (:f0027 ...) and their
-- sha256 (:h0027 ...) so the history rows match the bytes that were applied.
-- Any failed check raises, psql stops (ON_ERROR_STOP) and everything rolls back.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- 1. Guards: the database must be exactly the expected diverged state.
DO $$
DECLARE n int;
BEGIN
  IF current_user <> (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'users') THEN
    RAISE EXCEPTION 'run as the owner of public.users (saniapp), not %', current_user;
  END IF;
  SELECT count(*) INTO n FROM drizzle.__drizzle_migrations;
  IF n <> 30 THEN RAISE EXCEPTION 'expected 30 migration rows, found %', n; END IF;
  -- drizzle-kit records sha256(file); hand-applied rows carry the tag name.
  SELECT count(*) INTO n FROM drizzle.__drizzle_migrations WHERE hash IN (
    '86539ac9e13467a0daa1b62d67211592d466244c59e921e279029b2fe4985d73', '0027_glamorous_lilandra',
    '3779f3d4fd1eeb99b804ae1773e36512fdc95dacf5ca72c6d3ff1ed088472c90', '0028_nifty_vindicator',
    '2093b45c6f1bd1200353b30474f8b93c6c37931fb133433bb38d546f9fbffe8f', '0029_nostalgic_mandroid');
  IF n <> 3 THEN RAISE EXCEPTION 'production-branch rows 0027-0029 not all present (found %)', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations
                 WHERE hash IN ('f8cfb08caf885f15d9bf646626336f1a5caf5e87f4e6ed1db6ced3b8c0cd5269', '0026_gauntlet_crash_reports')) THEN
    RAISE EXCEPTION '0026_gauntlet_crash_reports row missing';
  END IF;
  IF to_regclass('public.incident_addenda') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_owner') THEN
    RAISE EXCEPTION 'V2 objects already present: reconciliation ran before or the DB is not the expected one';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'chat_group_members' AND column_name = 'muted')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'news_reports' AND column_name = 'target_type') THEN
    RAISE EXCEPTION 'chat/news tables are not in the post-0029 shape';
  END IF;
END $$;

-- 2. Snapshot what must survive unchanged (compared in step 6).
CREATE TEMP TABLE reconcile_before ON COMMIT DROP AS
SELECT 'news_reports' AS t, count(*) AS n, md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) AS digest FROM news_reports r
UNION ALL SELECT 'user_blocks', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM user_blocks r
UNION ALL SELECT 'chat_groups', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM chat_groups r
UNION ALL SELECT 'chat_group_members', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM chat_group_members r
UNION ALL SELECT 'chat_messages', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM chat_messages r
UNION ALL SELECT 'news_replies', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM news_replies r
UNION ALL SELECT 'news', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM news r
UNION ALL SELECT 'notifications', count(*), md5(coalesce(string_agg(r::text, '|' ORDER BY r.id), '')) FROM notifications r
UNION ALL SELECT 'users', count(*), NULL FROM users
UNION ALL SELECT 'users_owner', count(*), NULL FROM users WHERE role::text = 'owner'
UNION ALL SELECT 'missions', count(*), NULL FROM missions
UNION ALL SELECT 'missions_legacy_patient',
  count(*) FILTER (WHERE coalesce(patient_info, '') <> '' OR coalesce(notes, '') <> ''),
  md5(coalesce(string_agg(id || ':' || coalesce(patient_info, '') || ':' || coalesce(notes, ''), '|' ORDER BY id), '')) FROM missions
UNION ALL SELECT 'incident_reports', count(*), md5(coalesce(string_agg(id || ':' || coalesce(content_encrypted, ''), '|' ORDER BY id), '')) FROM incident_reports;

-- 3. Main V2 migrations, byte for byte from lib/db/drizzle.
\i :f0027
\i :f0028
\i :f0029
\i :f0030
\i :f0031

-- 4. Carry chat/news into the main line (no-op on production by design).
\i :f0032

-- 5. History: keep the three production-branch rows as they are (they record
--    what happened), append main's rows the way drizzle-kit migrate writes them.
INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES
  (:'h0027', 1789065689031),  -- 0027_incident_addenda
  (:'h0028', 1791346602303),  -- 0028_rollen_v2
  (:'h0029', 1791381004750),  -- 0029_einsatz_v2
  (:'h0030', 1791381896070),  -- 0030_bericht_v2
  (:'h0031', 1791384617957),  -- 0031_globale_rollen_entfernen
  (:'h0032', 1792070890000);  -- 0032_chat_news_carry

-- 6. Postconditions. Any failure rolls the whole transaction back.
DO $$
DECLARE r record; n int;
BEGIN
  -- Chat/news data and legacy patient fields untouched, row for row.
  FOR r IN
    WITH after AS (
      SELECT 'news_reports' AS t, count(*) AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) AS digest FROM news_reports x
      UNION ALL SELECT 'user_blocks', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM user_blocks x
      UNION ALL SELECT 'chat_groups', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM chat_groups x
      UNION ALL SELECT 'chat_group_members', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM chat_group_members x
      UNION ALL SELECT 'chat_messages', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM chat_messages x
      UNION ALL SELECT 'news_replies', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM news_replies x
      UNION ALL SELECT 'news', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM news x
      UNION ALL SELECT 'notifications', count(*), md5(coalesce(string_agg(x::text, '|' ORDER BY x.id), '')) FROM notifications x
      UNION ALL SELECT 'users', count(*), NULL FROM users
      UNION ALL SELECT 'users_owner', count(*), NULL FROM users WHERE is_owner
      UNION ALL SELECT 'missions', count(*), NULL FROM missions
      UNION ALL SELECT 'missions_legacy_patient',
        count(*) FILTER (WHERE coalesce(patient_info, '') <> '' OR coalesce(notes, '') <> ''),
        md5(coalesce(string_agg(id || ':' || coalesce(patient_info, '') || ':' || coalesce(notes, ''), '|' ORDER BY id), '')) FROM missions
      UNION ALL SELECT 'incident_reports', count(*), md5(coalesce(string_agg(id || ':' || coalesce(content_encrypted, ''), '|' ORDER BY id), '')) FROM incident_reports
    )
    SELECT b.t, b.n AS n_before, a.n AS n_after, b.digest AS d_before, a.digest AS d_after
    FROM reconcile_before b JOIN after a USING (t)
  LOOP
    IF r.n_before <> r.n_after OR r.d_before IS DISTINCT FROM r.d_after THEN
      RAISE EXCEPTION 'table % changed: % -> % rows (digest % -> %)', r.t, r.n_before, r.n_after, r.d_before, r.d_after;
    END IF;
  END LOOP;

  -- V2 roles: no 'owner' role left, every school has the three templates,
  -- every account's role key exists in its school, no global role rows.
  IF EXISTS (SELECT 1 FROM users WHERE role = 'owner') THEN RAISE EXCEPTION 'users still carry role owner'; END IF;
  IF EXISTS (SELECT 1 FROM roles WHERE school_id IS NULL) THEN RAISE EXCEPTION 'global role rows left'; END IF;
  SELECT count(*) INTO n FROM (
    SELECT s.school_id FROM (SELECT id AS school_id FROM schools UNION SELECT school_id FROM users WHERE school_id IS NOT NULL) s
    WHERE (SELECT count(*) FROM roles ro WHERE ro.school_id = s.school_id AND ro.template_key IN ('leitung', 'sanitaeter', 'lehrkraft')) <> 3
  ) x;
  IF n > 0 THEN RAISE EXCEPTION '% schools lack a V2 role template', n; END IF;
  SELECT count(*) INTO n FROM users u WHERE u.school_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM roles ro WHERE ro.school_id = u.school_id AND ro.key = u.role);
  IF n > 0 THEN RAISE EXCEPTION '% accounts reference a role key their school does not have', n; END IF;

  -- V2 reports: every report is protected documentation (decision D1).
  IF EXISTS (SELECT 1 FROM incident_reports WHERE NOT documentation_required) THEN
    RAISE EXCEPTION 'incident report without documentation_required';
  END IF;

  -- History: 36 rows, newest is the carry migration.
  SELECT count(*) INTO n FROM drizzle.__drizzle_migrations;
  IF n <> 36 THEN RAISE EXCEPTION 'expected 36 migration rows after reconciliation, found %', n; END IF;
  IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) <> 1792070890000 THEN
    RAISE EXCEPTION 'newest history row is not 0032_chat_news_carry';
  END IF;
END $$;

COMMIT;
