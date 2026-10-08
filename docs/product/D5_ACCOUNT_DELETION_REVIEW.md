# D5 — Account deletion page vs. implementation

Owner decision D5: do not publish or finalize wording that promises deletion of data that may have to be kept for
documentation or retention. This review compares `landing-site/konto-loeschen.html` with
`POST /auth/account/delete` (`artifacts/api-server/src/routes/auth.ts`) and the V2 retention rules
(`INCIDENT_REPORT_V2.md` §8, `docs/datenschutz/Löschkonzept.md`). Status: 2026-10-07, branch `feat/v2-simplification`.

**Update 2026-10-07 (owner decision D5 approved):** the page and `datenschutz.html` §7 were rewritten to match the
implementation (section 2). Nothing was published or deployed. The table in section 1 is the original review of the
old wording and is kept as the record of what was wrong.

## 1. Statement by statement

| # | Page says | Implementation | Verdict |
|---|---|---|---|
| 1 | Deletion in the app is immediate; you are signed out and all sessions on your devices end. | Sessions and device tokens deleted, session cookie cleared, user cache invalidated. Requires a recent sign-in; local accounts must enter their password. | Correct. The recent-sign-in requirement is not mentioned (harmless). |
| 2 | By e-mail within 30 days. | Process, not code. | Not verifiable in code. |
| 3 | Deleted: account with name, e-mail, sign-in methods, key material. | User row deleted last; identities and crypto keys go by cascade. | Correct. |
| 4 | Deleted: sessions and registered devices. | `sessions`, `device_tokens` deleted. | Correct. |
| 5 | Deleted: notifications, duty status, absence requests, shift entries. | `notifications`, `duty`, `loa`, `shift_members` deleted; shifts the person created keep the shift, creator pseudonymised. | Correct. |
| 6 | Deleted: meeting sign-ups and read markers. | Sign-ups removed from `meeting_signups_json`; `news_reads` deleted. | Correct. "Not available" mission dismissals are deleted too (not mentioned, harmless). |
| 7 | Deleted: your access to encrypted reports. | `school_dek_wraps` of the person deleted. | Correct. |
| 8 | Reports, addenda, posts and mission history are not deleted but separated from your account: **"Statt deines Namens steht dort danach ‚gelöschter Nutzer'".** | Server-side links are pseudonymised (`author_id`, responder ids, addendum `author_id`, news author, mission requester/assignee/**completer**, activity log, access log, change logs, privacy requests, crypto grant log, report archive and discard log). **But report content is end-to-end encrypted and contains names the server cannot change:** V2 `responders[].name` (first aiders), addendum/correction `authorName`, V1 `signatures`. The first aider's name is part of the required documentation (DGUV V1 § 24 Abs. 6). | **Inaccurate.** The name of a first aider stays in the reports they documented, by design. The page must not promise its replacement. |
| 9 | These data are deleted after the school's periods (completed reports e.g. after five years). | Completed reports: 5 years after the end of the recording year. **V2 (D1):** unfinished reports that document a real first-aid event and missions marked "Erste Hilfe geleistet" are kept for the same 5 years. Unprotected drafts of the person stay until 30 days after their last change and are then deleted (the account deletion does not delete them: pre-V2 apps never mark drafts, so a draft may still be the only record). | Incomplete for V2. Needs to mention unfinished documentation. |
| 10 | An entry that and when the account was deleted stays in the school's change log for 12 months. | `role_change_log` entry `delete_user` with `actor_name` = the person's name and the former role; deleted after 12 months. | Correct in substance, but the entry **contains the name**; the page should say so. |
| 11 | Backups are overwritten after 30 days. | `ops/backup/schulsani-backup.sh`: `RETENTION_DAYS=30`. | Correct for the documented backup job. |
| — | (not on the page) Data on the device. | Encrypted local report drafts are removed on sign-out (`clearIncidentDraftsForUser`). | Could be mentioned. |
| — | (not on the page) Legacy mission notes. | `missions.patient_info` / `notes` are not about the deleting person and stay until D2 is completed. | Not relevant to the person's own data. |

Fixed during this review: `missions.completed_by`, `incident_reports.archived_by` and `report_discard_log.actor_id`
(new in V2) were not separated from the deleted account (commit `fix(api): kontoloeschung trennt auch …`).

## 2. Changes made (2026-10-07)

### Implementation

| Mismatch / gap | Fix | Commit |
|---|---|---|
| The last owner could delete their own account. With no approved owner left, the next new verified OIDC/Apple login to that school is bootstrapped as owner + Leitung (`reconcileAccount`), i.e. a stranger could take over the school. `DELETE /users/:id` already had the guard. | Self-deletion now calls `assertOwnerRemains` inside the transaction; 409 `LAST_OWNER` with the hint to transfer ownership. Test + mutation check. | `fix(api): letzter eigentuemer …` |
| `users.approved_by`, `loa.reviewed_by`, `school_dek_wraps.granted_by`, `school_exports.downloaded_by` kept the deleted account's id. | Set to the pseudonym `geloescht`. Test + mutation check. | same |
| Logout (and therefore account deletion) silently removes device-local report drafts — possibly the only record of a first-aid event (D1). | The logout confirmation warns when unsaved report input exists on the device. | `fix(app): abmelden warnt …` |
| English delete confirmation said reports "stay anonymized". | "stay with the school as documentation" (as in German). | same |

### Page `landing-site/konto-loeschen.html`

| Section | Old | New |
|---|---|---|
| 1 In der App | — | Fresh sign-in may be required; the last owner must transfer ownership first (Verwaltung → Mitglieder). |
| 3 Was wird sofort gelöscht? | list | same list + unsaved report drafts on the device are removed on sign-out. |
| 4 Was bleibt bestehen? | "anonymisiert", "Statt deines Namens steht dort danach ‚gelöschter Nutzer'" | Split into: reports/missions stay, link to the account removed (also unfinished first-aid reports); **name inside the E2E content stays** (first aider, addendum author); retention (5 years after the recording year incl. unfinished first-aid reports and missions marked "Erste Hilfe geleistet"; earlier server deletion after a confirmed school export; disposable drafts 30 days; other missions 12 months); change-log entry **with name and former role** for 12 months; other logs unlinked; backups up to 30 days. |

The client never renders the literal "gelöschter Nutzer"; the server stores the pseudonym `geloescht` (or `NULL` for
mission links). The page therefore no longer promises a visible replacement text.

### `landing-site/datenschutz.html` §7

- "Nicht eingereichte Entwürfe werden nach Ablauf der Frist automatisch entfernt" → disposable drafts 30 days;
  unfinished first-aid reports are documentation; reports are deleted 5 years after the recording year.
- "Zuordnung … anonymisiert" → link removed; names inside the encrypted content stay.

## 3. Open points (legal / owner review, not decided by the implementation)

1. The rewritten pages are factual but have not been reviewed by a lawyer. Publish only together with the Löschkonzept
   / AVV annex change for D1 (same release), after the schools have been informed.
2. E-mail path ("innerhalb von 30 Tagen"): process, not code. Support must apply the same rules (owner transfer, D1
   records stay), otherwise the page promises something the manual path does not do.
3. `datenschutz.html` §9 says "Server stehen in der EU (Frankfurt)"; `docs/datenschutz/DSFA.md` says "Netcup, Wien/EU".
   One of them is wrong; the owner must confirm the hosting location (not changed here).
4. Whether a first aider may demand removal of their name from a report (Art. 17 vs. the school's documentation duty,
   Art. 17 Abs. 3 lit. b/e) is a legal question for the school as controller. The page only states what happens.
5. Admin removal (`DELETE /users/:id`) deletes the user row but does **not** pseudonymise the references the self-service
   path handles (report author ids etc. keep a dangling id). Not a statement on the page (which covers self-deletion);
   listed as a follow-up in `V2_RELEASE_READINESS.md`.
