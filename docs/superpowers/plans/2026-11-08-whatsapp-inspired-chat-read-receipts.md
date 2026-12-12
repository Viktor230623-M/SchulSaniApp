# WhatsApp Inspired Chat and Read Receipts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute independent tasks with a review after each task. The root agent owns plan coordination, integration, Judge, and Verifier stages.

**Goal:** Add responsive private one to one chats, WhatsApp inspired inbox and conversation patterns, sender only read receipts, and permission correct chat header behavior.

**Architecture:** Reuse the existing end to end encrypted chat messages and key wraps. Add a direct conversation kind with a unique canonical pair key, plus immutable first read timestamps per message and reader. Expose minimal same school contacts, direct create, visible message acknowledgements, and sender scoped receipt details through authenticated APIs. Keep the client responsive and poll receipt metadata only while a conversation is focused.

**Tech Stack:** Expo Router, React Native, TypeScript, Express 5, Drizzle ORM, PostgreSQL, Vitest, Node test runner.

**Spec:** `docs/superpowers/specs/2026-11-08-whatsapp-inspired-chat-and-read-receipts-design.md`

## Global Constraints

1. Preserve E2E encryption. Never send plaintext, private keys, or public key material from the client in contact discovery or receipt requests.
2. Direct conversations must have exactly two approved users from the same school and one unique conversation per unordered user pair.
3. Derive acting and reader user IDs from the authenticated session. Enforce tenant, membership, authorship, and message visibility in every route.
4. Reader names and timestamps are visible only to the author of a message. Do not claim delivery because no device delivery acknowledgement exists.
5. Keep existing workspace edits. Do not modify `.engineering/baseline.md`.
6. Do not start a simulator. Verify native behavior in the user's iPad app for Mac when it is available.

---

### Task 1: Persist conversation kind and per message receipts

**Files:**

1. Modify `lib/db/src/schema/index.ts`.
2. Create the next additive migration under `lib/db/drizzle/`, expected name `0037_chat_direct_and_read_state.sql`, and update the Drizzle journal.
3. Add or update focused database migration tests under `lib/db/src` or `lib/db/tests`, following existing placement.

**Interfaces:**

1. `chat_groups.conversation_type` is `group` or `direct`, with existing rows defaulting to `group`.
2. `chat_groups.direct_pair_key` is nullable and has a unique partial index for direct conversations.
3. Add `chat_message_reads` with `message_id`, `user_id`, and immutable first `read_at`, unique on message and user.
4. Existing `ChatGroup` and `NewChatGroup` inferred types expose conversation kind and canonical pair key.

- [ ] **Step 1: Add failing migration shape tests**

Add assertions that the migration preserves old groups as `group`, creates a unique direct pair key, and adds indexed per message read receipts with cascade cleanup.

- [ ] **Step 2: Run the focused database tests and confirm they fail**

Run `pnpm --dir lib/db exec vitest run`. Expected: the test reports the missing direct conversation and receipt schema.

- [ ] **Step 3: Add the schema and additive SQL migration**

Use a text conversation type with a check constraint for `group` and `direct`. Use a nullable direct pair digest and a unique partial index. Add a receipt table with uniqueness on `(message_id, user_id)` and indexes supporting per message receipt lookup and per user cleanup.

- [ ] **Step 4: Run migration and database checks**

Run `pnpm --dir lib/db exec vitest run` and `pnpm --dir lib/db run check`. Expected: both pass and the schema matches the new migration.

- [ ] **Step 5: Commit the database change**

Use `feat(db): add direct chat and read receipt state`.

### Task 2: Add secure direct chat and read receipt APIs

**Files:**

1. Modify `artifacts/api-server/src/routes/chat.ts`.
2. Modify `artifacts/api-server/src/routes/chat.http.test.ts`.

**Interfaces:**

1. `GET /api/chat/contacts` returns only `{ id, name, hasEncryptionKey }` for approved users in the authenticated user's school, excluding the caller.
2. `POST /api/chat/direct` accepts `{ recipientId, wrappedKeys }`. The server derives the creator, validates exactly two eligible recipients, and returns `{ conversation, created }`. A repeated or concurrent pair request returns the existing direct conversation with `created: false`.
3. `POST /api/chat/groups/:groupId/read` accepts `{ messageIds }` with at most 50 substantially visible message IDs, derives the reader from auth, and records first reads with conflict safe insertion.
4. `GET /api/chat/groups/:groupId/read-receipts?messageIds=...` accepts at most 50 message IDs and returns `{ messageId, readers: [{ userId, name, readAt }] }` only for messages authored by the caller.
5. Existing `/groups` results include `conversationType` and an unread count that excludes the caller's own messages.
6. Existing group membership mutation rejects direct conversations.
7. Direct titles are derived from the other member's database display name in the response; do not trust a client supplied title.

- [ ] **Step 1: Add failing HTTP cases**

Cover contact tenant scope and minimal shape, no group permission requirement for contacts or direct creation, keyless and unapproved recipient rejection, duplicate pair idempotency, concurrent pair uniqueness, exactly two members, direct member mutation rejection, immutable first read time, same school and membership checks, nonauthor receipt denial, and account or membership cleanup.

- [ ] **Step 2: Run the focused API test and confirm expected failures**

Run `pnpm --dir artifacts/api-server exec vitest run src/routes/chat.http.test.ts`. Expected: tests fail because contacts, direct conversations, and read receipts are not implemented.

- [ ] **Step 3: Implement the routes and receipt queries**

Hash the sorted pair of authenticated and recipient user IDs for the direct unique key. Insert the group with conflict safe handling, then insert its two members and two envelopes in the same transaction. Never accept more than the authenticated user and selected recipient. For read acknowledgements, validate that each message belongs to the group and insert with `ON CONFLICT DO NOTHING` so retries preserve the original `read_at`. For receipt lookup, confirm each requested message belongs to the group and is authored by the caller before returning reader names or times.

- [ ] **Step 4: Re run the focused API test and typecheck**

Run `pnpm --dir artifacts/api-server exec vitest run src/routes/chat.http.test.ts` and `pnpm --dir artifacts/api-server exec tsc -p tsconfig.json --noEmit`. Expected: tenant and authorization cases pass, with no new plaintext response fields.

- [ ] **Step 5: Commit the API change**

Use `feat(api): add private chats and read receipts`.

### Task 3: Add private contact picker and WhatsApp inspired inbox

**Files:**

1. Modify `artifacts/paramedic-app/models/index.ts`.
2. Modify `artifacts/paramedic-app/services/ApiService.ts`.
3. Modify `artifacts/paramedic-app/app/(tabs)/chat/index.tsx` and `artifacts/paramedic-app/app/(tabs)/chat/_layout.tsx`.
4. Create `artifacts/paramedic-app/app/(tabs)/chat/new.tsx`.
5. Modify `artifacts/paramedic-app/constants/i18n.ts`.
6. Add focused client tests under `artifacts/paramedic-app/tests/`.

**Interfaces:**

1. `ChatGroupItem` gains `conversationType` and `unreadCount` while preserving existing fields, including `unreadableCount` behavior on `ChatHistoryPage`.
2. `ChatContact` is `{ id: string; name: string; hasEncryptionKey: boolean }`.
3. `ApiService.getChatContacts(): Promise<ChatContact[]>` calls the minimal directory endpoint.
4. `ApiService.createDirectChat(recipientId: string): Promise<ChatGroupItem>` creates and wraps a random chat key on device, sends envelopes only, returns or opens an existing pair when a race is lost, and never caches a newly generated key for a conversation the server did not create.
5. The plus action is available to every chat user and opens a searchable contact picker. Group creation remains permission gated.
6. Inbox filters are All, Unread, Direct, and Groups. Rows use initials avatars, last message preview, time, unread count, encryption, and mute state.
7. The nonmanager header has no admin icon or blank leading control. Manager access uses `canSeeManagement`, not a separate approximate permission check.

- [ ] **Step 1: Add failing client tests for new chat and inbox behavior**

Cover contact eligibility, direct creation key wrapping, duplicate conversation response, manager and nonmanager group actions, unread filtering, direct versus group rows, and no nonmanager admin header control.

- [ ] **Step 2: Run focused client checks and confirm expected failures**

Run `node --test artifacts/paramedic-app/tests/chat-direct-conversation.test.mjs artifacts/paramedic-app/tests/chat-inbox-layout.test.mjs`. Expected: tests fail because the contact flow and conversation kind do not exist.

- [ ] **Step 3: Add contact and direct conversation client methods**

Use the existing local key wrapping helper and `ChatHistoryApiError` behavior. Keep cryptographic key generation and wrapping on device; send only `recipientId` and wrapped envelopes.

- [ ] **Step 4: Build the contact picker and responsive inbox**

Use existing rounded surfaces and responsive sizing. Disable contacts without keys and explain why. Make the header plus action available to regular members; keep group creation behind `canSeeManagement`. Render a direct conversation title from the other member and group titles from the group record.

- [ ] **Step 5: Run focused client tests and typecheck**

Run `node --test artifacts/paramedic-app/tests/chat-direct-conversation.test.mjs artifacts/paramedic-app/tests/chat-inbox-layout.test.mjs` and `pnpm --dir artifacts/paramedic-app exec tsc -p tsconfig.json --noEmit`. Expected: all focused tests and TypeScript pass.

- [ ] **Step 6: Commit the client inbox change**

Use `feat(mobile): add private chat contact picker`.

### Task 4: Add read acknowledgements and WhatsApp inspired thread receipts

**Files:**

1. Modify `artifacts/paramedic-app/services/ApiService.ts`.
2. Modify `artifacts/paramedic-app/app/chat/[groupId].tsx` and direct group info screens as needed.
3. Modify `artifacts/paramedic-app/constants/i18n.ts`.
4. Modify `artifacts/paramedic-app/tests/chat-thread-layout.test.mjs` and add `artifacts/paramedic-app/tests/chat-read-receipts.test.mjs`.

**Interfaces:**

1. `ApiService.markChatRead(groupId, messageIds): Promise<void>` sends only visible message identifiers, bounded to 50 per request.
2. `ApiService.getChatReadReceipts(groupId, messageIds): Promise<ChatReadReceipt[]>` accepts up to 50 outgoing message IDs and returns names and server times for the signed in user's authored messages only.
3. `ChatReadReceipt` is `{ messageId: string; readers: Array<{ userId: string; name: string; readAt: string }> }`.
4. Thread focus acknowledges incoming messages only after each is at least 60 percent visible for 500 milliseconds, in batches of at most 50. Poll read metadata every 15 seconds while focused. Blur and background stop polling. Requests are stale guarded.
5. Sent bubbles show one neutral check after API acceptance. Fully read bubbles show double blue checks. Partially read bubbles show tappable “Seen by N” and a rounded accessible detail sheet with names and read times.
6. Direct threads apply the same receipt semantics with the one other member.

- [ ] **Step 1: Add failing receipt client tests**

Cover one check after send acceptance, read state after receipt update, partial reader count, details sheet names and times, direct conversation behavior, focus polling cleanup, blur, stale responses, and localized copy.

- [ ] **Step 2: Run focused receipt checks and confirm expected failures**

Run `node --test artifacts/paramedic-app/tests/chat-read-receipts.test.mjs artifacts/paramedic-app/tests/chat-thread-layout.test.mjs`. Expected: tests fail because read acknowledgements and receipt presentation are missing.

- [ ] **Step 3: Implement API methods and focus scoped receipt polling**

Acknowledge only after message history is loaded and viewability reports at least 60 percent visibility for 500 milliseconds. Poll only the read receipt endpoint, not encrypted message history. Abort timers and ignore stale responses when the route blurs or the group changes.

- [ ] **Step 4: Add receipt status inside outgoing bubbles**

Keep timestamp and check marks aligned inside the bubble. Use the user selected sender only visibility rule. Do not show other members' read names in the inbox or to nonauthors.

- [ ] **Step 5: Run focused checks and app typecheck**

Run `node --test artifacts/paramedic-app/tests/chat-read-receipts.test.mjs artifacts/paramedic-app/tests/chat-thread-layout.test.mjs` and `pnpm --dir artifacts/paramedic-app exec tsc -p tsconfig.json --noEmit`. Expected: focused tests and TypeScript pass.

- [ ] **Step 6: Commit the thread receipt change**

Use `feat(mobile): show sender only chat read receipts`.

### Task 5: Judge, correction, and verification

**Files:**

1. Review the complete diff across `lib/db`, `artifacts/api-server`, and `artifacts/paramedic-app`.
2. Update the feature spec only if implementation decisions require a reviewed correction.

**Interfaces:**

1. Judge checks every acceptance criterion against the actual diff and test evidence.
2. Verifier runs required focused suites and `pnpm run verify`, then checks `git diff --check`.
3. Any judge finding is returned to the owner for correction and rejudged before verification.

- [ ] **Step 1: Run the independent Judge review**

Require findings by severity, exact file and line, acceptance criterion, and reproduction. Expected: either pass or concrete correction requests.

- [ ] **Step 2: Resolve and rejudge findings**

Make only scoped corrections, rerun affected tests, and obtain a pass from the independent Judge.

- [ ] **Step 3: Run broad verification**

Run `pnpm run verify`, app TypeScript, API TypeScript, and `git diff --check`. Expected: all relevant checks pass with tenant and receipt authorization coverage.

- [ ] **Step 4: Verify native UI in the user's iPad app for Mac**

Inspect the inbox, direct thread, group thread, receipt detail, and nonmanager header across a narrow window and a wide resized window. Do not start a simulator. If the Mac app is unavailable, report the visual gap without treating automated tests as pixel verification.
