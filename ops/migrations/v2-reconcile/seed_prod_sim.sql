-- Synthetic data for the prod-shaped rehearsal database. No production content.
-- Shapes the V2 migrations care about: owner accounts, global role rows,
-- schools without role rows, missions with legacy patient fields, report
-- drafts, plus every chat/news table the production-only branch added.
BEGIN;

INSERT INTO schools (id, name, is_active, created_at, updated_at) VALUES
  ('gymbla', 'Gymnasium Bla', true, now() - interval '200 days', now()),
  ('rs-nord', 'Realschule Nord', true, now() - interval '100 days', now());
INSERT INTO school_settings (school_id, export_interval, created_at, updated_at) VALUES
  ('gymbla', 'annual', now(), now()), ('rs-nord', 'annual', now(), now());

-- Global role rows (school_id NULL), as older installs have them.
INSERT INTO roles (id, school_id, key, display_name, display_name_en, color, sort_order, is_system, created_at, updated_at) VALUES
  ('g-owner', NULL, 'owner', 'Eigentümer', 'Owner', '#0F766E', 10, true, now(), now()),
  ('g-admin', NULL, 'admin', 'Administrator', 'Administrator', '#DC2626', 20, true, now(), now()),
  ('g-sani', NULL, 'sanitaeter', 'Sanitaeter', 'Paramedic', '#16A34A', 60, true, now(), now()),
  ('g-teacher', NULL, 'teacher', 'Lehrer', 'Teacher', '#EA580C', 50, true, now(), now()),
-- One school-bound custom role in gymbla.
  ('s-gym-helfer', 'gymbla', 'helfer', 'Helfer', 'Helper', '#888888', 70, false, now(), now());
INSERT INTO role_permissions (id, role_id, permission, created_at) VALUES
  ('rp1', 'g-owner', 'users.read_all', now()), ('rp2', 'g-owner', 'roles.manage', now()),
  ('rp3', 'g-owner', 'reports.read_all', now()), ('rp4', 'g-owner', 'reports.see_patient_info', now()),
  ('rp5', 'g-owner', 'notifications.view_all', now()),
  ('rp6', 'g-admin', 'users.read_all', now()), ('rp7', 'g-admin', 'news.moderate', now()),
  ('rp8', 'g-sani', 'loa.create', now()), ('rp9', 'g-sani', 'missions.receive_alerts', now()),
  ('rp10', 'g-teacher', 'missions.create', now()), ('rp11', 's-gym-helfer', 'loa.create', now());

INSERT INTO users (id, first_name, last_name, email, role, school_id, is_approved, created_at, updated_at, must_change_password, password_version) VALUES
  ('u-owner', 'Olga', 'Owner', 'o@example.test', 'owner', 'gymbla', true, now(), now(), false, 1),
  ('u-admin', 'Adam', 'Admin', 'a@example.test', 'admin', 'gymbla', true, now(), now(), false, 1),
  ('u-sani1', 'Sara', 'Sani', 's1@example.test', 'sanitaeter', 'gymbla', true, now(), now(), false, 1),
  ('u-sani2', 'Tim', 'Sani', 's2@example.test', 'sanitaeter', 'gymbla', true, now(), now(), false, 1),
  ('u-lead', 'Lea', 'Leitung', 'l@example.test', 'sanitaeter_leitung', 'gymbla', true, now(), now(), false, 1),
  ('u-teach', 'Tom', 'Lehrer', 't@example.test', 'teacher', 'gymbla', true, now(), now(), false, 1),
  ('u-nord1', 'Nora', 'Nord', 'n@example.test', 'owner', 'rs-nord', true, now(), now(), false, 1),
  ('u-nord2', 'Ned', 'Nord', 'n2@example.test', 'sanitaeter', 'rs-nord', false, now(), now(), false, 1);

-- Three missions in gymbla, two with legacy patient_info (D2 shape).
INSERT INTO missions (id, title, description, location, priority, status, requested_at, requested_by, scheduled_for, patient_info, assigned_paramedic_id, notes, school_id) VALUES
  ('m1', 'Sturz', 'x', 'Turnhalle', 'high', 'completed', now() - interval '20 days', 'u-teach', now() - interval '20 days', 'legacy-1', 'u-sani1', NULL, 'gymbla'),
  ('m2', 'Kreislauf', 'x', 'Aula', 'medium', 'accepted', now() - interval '2 days', 'u-teach', now() - interval '2 days', 'legacy-2', 'u-sani2', '', 'gymbla'),
  ('m3', 'Probe', 'x', 'Hof', 'low', 'pending', now(), 'u-teach', now(), NULL, NULL, NULL, 'gymbla');
INSERT INTO mission_activity_log (id, user_id, mission_id, action, created_at, school_id) VALUES
  ('al1', 'u-sani1', 'm1', 'accepted', now() - interval '20 days', 'gymbla'),
  ('al2', 'u-sani1', 'm1', 'completed', now() - interval '19 days', 'gymbla'),
  ('al3', 'u-sani2', 'm2', 'accepted', now() - interval '2 days', 'gymbla');
INSERT INTO incident_reports (id, school_id, mission_id, author_id, status, created_at, updated_at, submitted_at, content_encrypted, content_key_version) VALUES
  ('r1', 'gymbla', 'm1', 'u-sani1', 'submitted', now() - interval '19 days', now(), now() - interval '19 days', 'ct-1', 1),
  ('r2', 'gymbla', 'm2', 'u-sani2', 'draft', now() - interval '1 day', now(), NULL, 'ct-2', 1);
INSERT INTO school_exports (id, school_id, from_at, to_at, report_count, status, created_at) VALUES
  ('e-ready', 'gymbla', NULL, now(), 1, 'ready', now() - interval '1 day');

-- News line plus everything from 0027/0028/0029 of the production-only branch.
INSERT INTO news (id, title, summary, content, category, status, published_at, author, author_id, school_id, meeting_notify_on_signup) VALUES
  ('n1', 'Fortbildung', 's', 'c', 'training', 'approved', now() - interval '10 days', 'Lea Leitung', 'u-lead', 'gymbla', false),
  ('n2', 'Hinweis', 's', 'c', 'announcement', 'approved', now() - interval '5 days', 'Olga Owner', 'u-owner', 'gymbla', false),
  ('n3', 'Nord intern', 's', 'c', 'update', 'approved', now(), 'Nora Nord', 'u-nord1', 'rs-nord', false);
INSERT INTO news_replies (id, school_id, news_id, author_id, author_name, content, status, removed_by_id, removed_at, created_at) VALUES
  ('nr1', 'gymbla', 'n1', 'u-sani1', 'Sara Sani', 'Bin dabei', 'visible', NULL, NULL, now() - interval '9 days'),
  ('nr2', 'gymbla', 'n1', 'u-sani2', 'Tim Sani', 'unpassend', 'removed', 'u-lead', now() - interval '8 days', now() - interval '9 days'),
  ('nr3', 'rs-nord', 'n3', 'u-nord2', 'Ned Nord', 'ok', 'visible', NULL, NULL, now());
INSERT INTO news_reports (id, school_id, target_id, target_type, reporter_id, reason, status, resolved_by_id, resolved_action, created_at, resolved_at) VALUES
  ('rep1', 'gymbla', 'n2', 'news', 'u-sani2', 'falsch', 'open', NULL, NULL, now() - interval '4 days', NULL),
  ('rep2', 'gymbla', 'nr2', 'reply', 'u-sani1', 'beleidigend', 'resolved', 'u-lead', 'content_removed', now() - interval '9 days', now() - interval '8 days');
INSERT INTO user_blocks (id, school_id, blocker_id, blocked_id, created_at) VALUES
  ('b1', 'gymbla', 'u-sani1', 'u-sani2', now() - interval '7 days');
INSERT INTO chat_groups (id, school_id, title, created_by, created_at, updated_at) VALUES
  ('cg1', 'gymbla', 'Dienstgruppe 5', 'u-lead', now() - interval '15 days', now()),
  ('cg2', 'rs-nord', 'Team Nord', 'u-nord1', now() - interval '3 days', now());
INSERT INTO chat_group_members (id, school_id, group_id, user_id, user_name, created_at, muted) VALUES
  ('cm1', 'gymbla', 'cg1', 'u-lead', 'Lea Leitung', now(), false),
  ('cm2', 'gymbla', 'cg1', 'u-sani1', 'Sara Sani', now(), true),
  ('cm3', 'gymbla', 'cg1', 'u-sani2', 'Tim Sani', now(), false),
  ('cm4', 'rs-nord', 'cg2', 'u-nord1', 'Nora Nord', now(), false);
INSERT INTO chat_messages (id, school_id, group_id, author_id, author_name, content, status, removed_by_id, removed_at, created_at) VALUES
  ('msg1', 'gymbla', 'cg1', 'u-lead', 'Lea Leitung', 'Morgen 7:45 Treffpunkt', 'visible', NULL, NULL, now() - interval '2 days'),
  ('msg2', 'gymbla', 'cg1', 'u-sani1', 'Sara Sani', 'ok', 'visible', NULL, NULL, now() - interval '2 days'),
  ('msg3', 'gymbla', 'cg1', 'u-sani2', 'Tim Sani', 'entfernt', 'removed', 'u-lead', now() - interval '1 day', now() - interval '2 days'),
  ('msg4', 'rs-nord', 'cg2', 'u-nord1', 'Nora Nord', 'Hallo', 'visible', NULL, NULL, now());
INSERT INTO notifications (id, user_id, type, title, body, related_id, priority, is_read, created_at, school_id) VALUES
  ('no1', 'u-sani1', 'chat', 'Dienstgruppe 5', 'Neue Nachricht', 'cg1', 'normal', false, now() - interval '2 days', 'gymbla'),
  ('no2', 'u-sani1', 'news', 'Fortbildung', 'Neu', 'n1', 'normal', true, now() - interval '10 days', 'gymbla');

COMMIT;
