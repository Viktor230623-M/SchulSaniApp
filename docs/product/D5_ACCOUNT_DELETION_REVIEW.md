# D5 — Account deletion page vs. implementation

Owner decision D5: do not publish or finalize wording that promises deletion of data that may have to be kept for
documentation or retention. This review compares `landing-site/konto-loeschen.html` (unchanged) with
`POST /auth/account/delete` (`artifacts/api-server/src/routes/auth.ts`) and the V2 retention rules
(`INCIDENT_REPORT_V2.md` §8, `docs/datenschutz/Löschkonzept.md`). Status: 2026-10-07, branch `feat/v2-simplification`.

**The page must not be changed or published from this document.** The proposed wording below is for the owner.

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

## 2. Proposed wording for sections 3 and 4 (for the owner, not applied)

> **3. Was wird gelöscht?**
> Dein Nutzerkonto mit E-Mail-Adresse, Anmeldewegen und Schlüsselmaterial; deine Sitzungen und registrierten Geräte;
> deine Benachrichtigungen, dein Dienststatus, deine Abwesenheitsanträge und Schicht-Eintragungen; deine Anmeldungen zu
> Treffen und Lesemarkierungen; dein Zugriff auf die verschlüsselten Einsatzberichte. Auf deinem Gerät gespeicherte
> Berichtsentwürfe werden beim Abmelden entfernt.
>
> **4. Was bleibt bestehen?**
> Die Schule ist für die Dokumentation des Schulsanitätsdienstes verantwortlich und muss Erste-Hilfe-Leistungen
> aufzeichnen. Einsatzberichte (auch noch nicht abgeschlossene Berichte zu einem Erste-Hilfe-Fall), Nachträge,
> Beiträge und Einsatzhistorie werden deshalb nicht gelöscht, sondern von deinem Konto getrennt. **Wenn du in einem
> Bericht als Ersthelfer:in genannt bist, bleibt dein Name dort Teil der Dokumentation.** Die Berichte sind
> Ende-zu-Ende verschlüsselt und werden nach den Fristen der Schule automatisch gelöscht (Einsatzberichte fünf Jahre
> nach Ende des Erfassungsjahres). Nicht abgeschlossene Entwürfe ohne Bezug zu einem Erste-Hilfe-Fall werden 30 Tage
> nach der letzten Änderung gelöscht.
>
> Ein Eintrag mit deinem Namen, dass und wann das Konto gelöscht wurde, bleibt zur Nachvollziehbarkeit im
> Änderungsprotokoll der Schule und wird nach 12 Monaten gelöscht. Sicherungskopien werden nach 30 Tagen überschrieben.

## 3. Open points for the owner

1. Approve or adjust the wording above together with the Löschkonzept/AVV change for D1 (same release).
2. Decide whether the e-mail path ("innerhalb von 30 Tagen") has an internal procedure that applies the same rules.
3. The Datenschutzerklärung (`landing-site/datenschutz.html`) should be checked against the same points before release.
