# WhatsApp Inspired Chat and Read Receipts Design

## Goal

Make SchulSaniApp chat feel familiar and immediate by borrowing useful messaging patterns from the supplied WhatsApp screenshots, while preserving SchulSaniApp's visual identity and end to end encryption. Add private one to one conversations and group read receipts that reveal reader names and read times only to the author of each message.

## Current State

The mobile app has a group inbox and a text conversation screen. Incoming and outgoing messages already use separate rounded bubbles. The inbox has group title, preview, time, encryption and mute indicators. Chat content is encrypted on the device before the API receives it. New conversations can currently be created only by users with group management permission.

The API has authenticated group and message routes with school and membership checks. The database stores group membership and encrypted message rows, but it has no read cursor or receipt model. Chat refreshes on focus and manual pull; there is no realtime transport. The chat has no photo, voice, or video call message types, so those controls shown in the reference are outside this change.

## Design Decisions

### Visual direction

Use the screenshots for layout and interaction cues, not as a pixel copy. Keep SchulSaniApp's existing typography, colors, rounded surfaces, and encryption status.

The inbox will use direct contact initials or group initials avatars, stronger latest message previews, right aligned times, unread badges, and compact All, Unread, Direct, and Groups filters. Keep search. A new conversation action is available to every member and opens a searchable list of eligible contacts. Group creation remains available only to group managers. The nonmanager chat header must not render an admin control or an empty leading placeholder. Do not add unsupported Spam, Archive, Favorites, camera, call, or Meta AI features.

Private conversations contain exactly two members. The title and avatar are derived locally from the other member. A searchable contacts endpoint exposes only approved users in the same school, their display name, identifier, and whether they have an encryption key. Users without a key remain visible but cannot be selected. Creating the same pair twice returns the existing private conversation. Direct conversations cannot be converted into groups or have members added.

The conversation will use compact incoming and outgoing bubbles with asymmetric lower corners, aligned timestamps, and a quiet sent check. Show read status on the sender's outgoing messages. Keep the secure chat indicator visible and the composer rounded and responsive. Do not add decorative WhatsApp wallpaper or copy WhatsApp marks.

### Read receipt semantics

The sender sees the names and server recorded first read times of conversation members for each authored message. Other members cannot query these details. Message contents stay encrypted. The server stores only conversation and message identifiers plus read metadata. The inbox unread count counts incoming messages without a receipt for the current member; a user's own messages do not count as unread.

Only messages that are substantially visible in the focused conversation are acknowledged as read. A message qualifies after at least 60 percent visibility for 500 milliseconds. Retries cannot change its first server recorded read time. An outgoing message shows a single neutral check after the server accepts it. When every other current conversation member has read that message, it shows double blue checks. For partial reads, show “Seen by N”; tapping the receipt opens the names and times. Do not claim delivered status because there is no device delivery acknowledgement system.

### Data and API

Represent conversation type explicitly as group or direct. A direct conversation has a server generated unique key for the sorted pair of user identifiers. A unique database constraint prevents duplicate private threads, including concurrent create requests. Keep the existing encrypted message and group key wrap tables for both conversation types. A direct conversation always has exactly two current members.

Add a `chat_message_reads` table with `(message_id, user_id)` uniqueness and immutable `read_at` per first acknowledgement. Add additive database migrations and cascade cleanup. Removing and readding a group member does not reveal prior receipt detail to the readded membership; reads are scoped to current membership.

Add an authenticated direct contact route that returns only approved same school contacts and encryption key eligibility. Add an authenticated direct conversation create route that accepts a recipient identifier and two client created key envelopes. Derive the creator from the authenticated session, validate that both accounts are approved members of the same school with registered encryption keys, and enforce the unique pair constraint transactionally. Do not accept a title, member list, public key, or plaintext from the client for a direct conversation. Group membership update routes reject direct conversations.

Add an authenticated read acknowledgement route accepting a bounded list of visible message identifiers. Derive the reader identity from the authenticated session, validate that the reader is an active member of the same school and conversation, and accept only messages in that conversation. Insert receipts with conflict-safe behavior that preserves the first `read_at`. Receipt detail queries are limited to authored message identifiers and return reader names and timestamps only to the author.

Expose receipts only for messages authored by the requesting user. Use a focused receipt query for the currently loaded outgoing message identifiers rather than repeatedly downloading and decrypting message ciphertext. Limit requested identifiers to the existing page size, enforce conversation membership and authorship on every request, and return member display name and server read time only to the message author.

While a conversation is focused, refresh receipt state on a modest interval. Stop polling on blur or background. Acknowledgements are idempotent and should be batched through the newest loaded message.

## Privacy and Security

Read names and times are activity metadata and are not end to end encrypted. The feature clearly limits access to the author of each message and never places plaintext in acknowledgement or receipt requests. All endpoints retain tenant, membership, message visibility, and author checks. Contact discovery exposes no public keys or other profile fields. Private conversation creation can only include the authenticated user and one eligible same school recipient. Receipt data is removed through the existing membership and account deletion cleanup paths.

Do not infer delivery from push notification attempts. Do not return another user's read metadata in the inbox or to non authors. Do not expose read details for removed messages or messages outside the current conversation membership.

## Failure Behavior

If an acknowledgement fails, keep the conversation usable and retry on the next focused refresh. Do not show a message as read until the server confirms the receipt. If receipt detail fetching fails, retain the last known safe state and offer a refresh path. If a user loses conversation membership, the existing authorization behavior remains authoritative.

## Acceptance Criteria

1. Inbox and conversation layouts adapt from narrow iPhone widths to resized iPad and Mac windows, without clipped rows, composer, or receipts.
2. Inbox rows clearly distinguish unread direct conversations and groups and include readable initials avatar, title, preview, and time.
3. Outgoing messages show server accepted state and group read state without claiming delivery.
4. A member viewing a conversation records first read times only for substantially visible messages.
5. Only the author of an outgoing message can fetch reader names and times for it.
6. Nonmembers, other schools, nonauthors, removed messages, malformed IDs, and stale acknowledgements cannot read or alter receipts.
7. Every approved same school account can discover eligible contacts and create a private conversation without group management permission.
8. Private conversations have exactly two eligible members, use end to end encrypted key envelopes, and are unique for each user pair under concurrent create attempts.
9. Contact discovery returns only minimal profile data, and users without encryption keys cannot be selected.
10. Nonmanagers do not see an admin control, a dot, or an empty admin placeholder in the chat header.
11. Message ciphertext and decryption behavior are unchanged by the receipt feature.
12. Receipt polling runs only while a conversation is active and stops when it loses focus.
13. English and German labels, dark and light themes, touch targets, Dynamic Type reflow, and VoiceOver names remain usable.
14. Automated checks cover direct conversation creation, duplicate and concurrent pairs, tenant isolation, encryption eligibility, migration, membership, authorship, immutable per message first reads, deletion cleanup, client visibility based acknowledgements, admin visibility, and receipt rendering.
15. Verify native behavior in the user's iPad app for Mac. Do not start an iPhone simulator for this feature.

## Out of Scope

Photo and video messages, voice notes, calls, presence or last seen, typing indicators, archive and spam folders, favorites, end user read receipt settings, blocking, and WhatsApp branding are not part of this release.

## Decision Needed

This design records the user's approval of sender only reader names and times, plus private one to one conversations. Implementation should follow the acceptance criteria above.
