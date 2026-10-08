# Role System V2

## 1. Problems with the current model

1. `users.role` is a Postgres enum with six fixed values. A tenant can create a role row in the roles
   screen, but no user can ever hold it. Custom roles are a dead end.
2. Role rows exist both globally (`school_id IS NULL`) and per school, merged at read time. This is
   hard to reason about, and the role screen edits rows that other tenants share.
3. Owner is an ordinary role value, yet it is special-cased in the grant rule and in the OIDC
   bootstrap. Changing someone's "role" can silently change ownership.
4. Admins see 21 low-level permissions in one flat list.
5. Some actions are not gated at all (accepting missions, writing reports). Others are gated by
   permissions that mean something else (`users.read_all` gates privacy requests).
6. `notifications.view_all` lets a role read everyone's notifications, which carry personal details.

## 2. Model

```
tenant (school)
  └─ role (tenant row: key, display name, active flag, template origin)
        └─ permissions (precise, server-checked)
user ── role key (one role per user, within the user's tenant)
     └─ is_owner flag (ownership, independent of the daily role)
```

Three layers:

| Layer | Who sees it | Purpose |
|---|---|---|
| **Capability areas with levels** | Every admin in the roles screen | Understandable choices: "Einsätze: übernehmen", "Berichte: alle lesen". |
| **Permissions** | Server; "Erweitert" view in the roles screen | Precise authorisation; the only thing the server checks. |
| **Owner flag** | Owners only | Ownership transfer and exceptional tenant security. |

The capability catalog (areas, levels, templates) is plain data in the shared package
`lib/domain` (`@workspace/domain`), used by both server and client. The server never trusts a level
name from the client; it only accepts permission lists and checks them.

## 3. Permission catalog V2

Changes against today are marked. Keys that keep their meaning keep their name, so existing rows
and tests stay valid.

| Area | Permission | Meaning | Change |
|---|---|---|---|
| Einsätze | `missions.create` | Raise an alarm | — |
| | `missions.respond` | Accept, mark on site, complete own missions; "not available" | **new** (was ungated) |
| | `missions.receive_alerts` | Receive alarm push | — (non-privileged) |
| | `missions.view_all` | See all missions, not only own/open/assigned | now **enforced** in `GET /missions` |
| | `missions.moderate` | Cancel or complete any mission | — |
| Berichte | `reports.write` | Create and edit own report drafts, complete them | **new** (was ungated) |
| | `reports.read_all` | Read all reports, edit any draft, archive | — |
| | `reports.see_patient_info` | Patient data, key distribution, export (with `read_all`) | — |
| Dienst | `loa.create` | Request own absence | — |
| | `loa.moderate` | Approve/reject absences | — |
| | `loa.self_approve` | Approve own absence (advanced only) | — |
| | `roster.manage` | Edit the roster | — |
| Neuigkeiten | `news.publish_direct` | Publish without review | — |
| | `news.moderate` | Approve/reject others' posts | — |
| Team | `users.read_all` | See all members | — |
| | `users.read_pending` | See the approval queue | — |
| | `users.approve` | Approve new members | — |
| | `users.assign_role` | Change a member's role | — |
| | `users.correct_profile` | Correct names / e-mail | — |
| | `users.delete` | Remove members | — |
| | `roles.manage` | Create/edit/disable/delete roles | grantable by **owners** only |
| Statistik | `activity.view` | Aggregated activity per member | — |
| Schule | `settings.manage` | Tenant settings (report vitals) | **new** |
| | `privacy.manage` | Handle data-subject requests | **new** (was `users.read_all`, audit M2) |
| — | `notifications.view_all` | Read everyone's notifications | **removed** |

## 4. Capability areas and levels

Levels are cumulative within an area. A role whose permissions in an area match no level exactly
shows "Benutzerdefiniert" for that area; the advanced view shows the exact list.

| Area | Level key | Label (de) | Permissions |
|---|---|---|---|
| `missions` | `none` | Kein Zugriff | — |
| | `alarm` | Alarm auslösen | `missions.create` |
| | `respond` | Einsätze übernehmen | + `missions.respond`, `missions.receive_alerts` |
| | `lead` | Einsätze leiten | + `missions.view_all`, `missions.moderate` |
| `reports` | `none` | Kein Zugriff | — |
| | `own` | Eigene Berichte | `reports.write` |
| | `all` | Alle Berichte | + `reports.read_all`, `reports.see_patient_info` |
| `duty` | `none` | Nur ansehen | — |
| | `request` | Abwesenheit beantragen | `loa.create` |
| | `manage` | Dienst planen | + `loa.moderate`, `roster.manage` |
| `news` | `read` | Lesen und vorschlagen | — |
| | `publish` | Veröffentlichen und freigeben | `news.publish_direct`, `news.moderate` |
| `team` | `none` | Kein Zugriff | — |
| | `view` | Mitglieder sehen | `users.read_all` |
| | `manage` | Mitglieder verwalten | + `users.read_pending`, `users.approve`, `users.assign_role`, `users.correct_profile`, `users.delete` |
| | `admin` | Mitglieder und Rollen verwalten | + `roles.manage` |
| `statistics` | `none` / `view` | Statistik | `activity.view` |
| `school` | `none` / `manage` | Schule verwalten | `settings.manage`, `privacy.manage` |

`loa.self_approve` belongs to no level (advanced view only).

## 5. Default templates

| Template key | Name | missions | reports | duty | news | team | statistics | school |
|---|---|---|---|---|---|---|---|---|
| `leitung` | Leitung | lead | all | manage | publish | admin | view | manage |
| `sanitaeter` | Sanitäter | respond | own | request | read | none | none | none |
| `lehrkraft` | Lehrkraft | alarm | none | none | read | none | none | none |

Templates are strong defaults, not limits:

- Every tenant gets its own copy as role rows (`template_key` records the origin).
- Display names and capabilities of default roles can be edited; default roles can be disabled
  but not deleted (`is_system`).
- "Neue Rolle" starts from a template or from an existing role (duplicate).

## 6. Owner

Ownership is the boolean `users.is_owner`, independent of the role:

- An owner holds **every** permission of the catalog, regardless of role.
- Only owners can: grant or revoke ownership, modify an owner's account, add `roles.manage` to a role.
- Every tenant keeps at least one approved owner (checked in the same transaction as the change).
- First sign-in to an empty tenant (existing OIDC bootstrap) creates an owner with role `leitung`.
- Day-to-day administration needs no owner: Leitung can approve members, assign roles, and edit
  roles within its own permissions.
- The UI shows ownership only to owners (Verwaltung → Mitglieder → "Eigentümer" badge and the
  transfer action).

## 7. Grant rules (server, `lib/roleAssignment.ts`, `routes/roles.ts`)

1. **Subset rule (unchanged):** an actor may assign role R, or modify an account that holds R, only if
   the actor holds every permission of R (except the non-privileged `missions.receive_alerts`).
2. **Role editing (unchanged):** an actor can add or remove only permissions they hold.
3. **`roles.manage`:** only owners can add it to a role. Existing holders keep it.
4. **Owners:** only owners modify owner accounts or change the owner flag. Owners bypass 1 and 2
   because they hold everything.
5. **Self-targeting stays blocked** for role changes, approval, deletion and ownership.
6. **Lockout guard:** after any change, the tenant must still have an approved owner, and every
   essential permission (`users.assign_role`, `roles.manage`) must still have an approved holder
   (owners count). Checked inside the transaction with row locks (existing `assertAdminReachable`).
7. **Tenant scope:** all role reads and writes filter on the actor's `school_id`. Role keys are
   unique per tenant. Assigning a key that does not exist (or is disabled) in the actor's tenant is
   rejected with 400.

No numeric hierarchy exists anywhere.

## 8. Role operations

| Operation | Endpoint | Rules |
|---|---|---|
| List | `GET /roles` | Every member (display data + member count). Disabled roles flagged. |
| Catalog | `GET /roles/catalog` | `roles.manage`. Permissions, areas with levels, templates with their permissions. |
| Flat catalog | `GET /roles/permissions` | `roles.manage`. Permission list only (shape read by deployed app versions). |
| Create | `POST /roles` `{displayName, templateKey? , fromRoleId?}` | `roles.manage`. Key generated server-side from the name. Initial permissions = template/source, checked by rule 2 and 3. |
| Edit | `PATCH /roles/:id` | Name, colour, order. |
| Set permissions | `PUT /roles/:id/permissions` | Rules 2, 3, 6. |
| Disable / enable | `POST /roles/:id/disable`, `/enable` | Disabled roles cannot be newly assigned. Holders keep their permissions until reassigned (soft phase-out). |
| Delete | `DELETE /roles/:id` `{reassignTo?}` | Not for `is_system`. With holders: `reassignTo` required; every holder is moved inside one transaction, each move checked by rule 1 against the target role. Then the role row is removed. Rule 6 is checked last. |
| Owner transfer | `POST /users/:id/owner` `{isOwner}` | Owners only; rule 5 and 6. |

**History is preserved:** `role_change_log` records role key and display name in `before`/`after`
snapshots, so deleted roles stay understandable in the audit log. Reports never reference roles.

## 9. Migration from the six system roles (`0028_rollen_v2.sql`)

Principle: **no user gains or loses effective permissions silently**, except the deltas listed below.

1. `users.role` changes from enum to text (same values). Enum type `user_role` is dropped.
2. New columns: `users.is_owner`, `roles.is_active`, `roles.template_key`.
3. For every tenant (from `schools` and from distinct `users.school_id`), the global role rows are
   copied into tenant rows with their permissions, unless a tenant row with that key exists.
   Keys used by users of the tenant but still missing get the legacy default permissions.
4. Existing implicit access is made explicit: every copied role gains `missions.respond` and
   `reports.write`. Roles with `users.read_all` gain `privacy.manage`. Roles with
   `reports.read_all` and `reports.see_patient_info` gain `settings.manage`.
5. `notifications.view_all` is removed from all roles.
6. Owners: `is_owner = true`, role `owner` → `leitung`. Effective permissions stay "everything".
7. Templates: `leitung` and `lehrkraft` are inserted per tenant if missing. The tenant role
   `sanitaeter` becomes the Sanitäter default (`template_key = 'sanitaeter'`, display name
   "Sanitäter") and gains `missions.create` (delta, see below).
8. The `owner` role rows are deleted (no holders remain).
9. Legacy roles `admin`, `sanitaeter_leitung_admin`, `sanitaeter_leitung`, `teacher` stay as tenant
   custom roles with their exact permissions and existing names. The roles screen labels them
   "Ältere Rolle" and offers "Mitglieder übertragen und löschen".
10. Global rows stay in the table after 0028 but are no longer read; `0031_globale_rollen_entfernen` deletes them
    and makes `roles.school_id` NOT NULL.

### Behaviour deltas (confirmed by the owner, 2026-10-07, D3/D4)

| Delta | Why |
|---|---|
| Sanitäter can raise alarms (`missions.create`). | The default role should equal the template. Low risk: an alarm only notifies on-duty members. |
| Members of legacy roles keep their legacy names until a Leitung merges them. | Merging automatically would grant or remove permissions (e.g. `sanitaeter_leitung` has no user management, Leitung does). |
| `notifications.view_all` disappears. | Privacy; no screen depends on another person's notifications. |
| Privacy requests need `privacy.manage` instead of `users.read_all`. | Audit M2. Migration grants it to the same roles, so nobody loses access. |

### OIDC group mapping

`groupToRoleMap` in the provider config maps groups to role keys. Existing keys (`teacher`, …) keep
working because the legacy roles keep their keys. New installs should map to `leitung`,
`sanitaeter`, `lehrkraft`. Mapping to `owner` is no longer possible (ownership is never granted by a
group).
