# WhatsApp Inspired Chat and Read Receipts Design

## Goal

Make SchulSaniApp chat feel familiar and immediate by borrowing useful messaging patterns from the supplied WhatsApp screenshots, while preserving SchulSaniApp's visual identity and end to end encryption. Add group read receipts that reveal reader names and read times only to the author of each message.

## Current State

The mobile app has a group inbox and a text conversation screen. Incoming and outgoing messages already use separate rounded bubbles. The inbox has group title, preview, time, encryption and mute indicators. Chat content is encrypted on the device before the API receives it.

The API has authenticated group and message routes with school and membership checks. The database stores group membership and encrypted message rows, but it has no read cursor or receipt model. Chat refreshes on focus and manual pull; there is no realtime transport. The chat has no photo, voice, or video call message types, so those controls shown in the reference are outside this change.

## Design Decisions

### Visual direction

Use the screenshots for layout and interaction cues, not as a pixel copy. Keep SchulSaniApp's existing typography, colors, rounded surfaces, and encryption status.

The inbox will use group initials avatars, stronger latest message previews, right aligned times, unread badges, and compact All and Unread filters. Keep search. Since this app only has group conversations, do not add a redundant Groups filter. Do not add unsupported Spam, Archive, Favorites, camera, call, or Meta AI features.

The conversation will use compact incoming and outgoing bubbles with asymmetric lower corners, aligned timestamps, and a quiet sent check. Show read status on the sender's outgoing messages. Keep the secure chat indicator visible and the composer rounded and responsive. Do not add decorative WhatsApp wallpaper or copy WhatsApp marks.

### Read receipt semantics

The sender sees the names and server recorded read times of group members who have read through each authored message. Other group members cannot query these details. Message contents stay encrypted. The server stores only message identifiers and read metadata. The inbox unread count is computed from the member's read cursor and incoming messages; a user's own messages do not count as unread.

A chat marks messages read through the newest successfully loaded message when the conversation is focused. The read cursor advances only; retries or stale clients cannot move it backward. An outgoing message shows a single neutral check after the server accepts it. When every other current group member has read through that message, it shows double blue checks. For partial reads, show “Seen by N”; tapping the receipt opens the names and times. Do not claim delivered status because there is no device delivery acknowledgement system.

### Data and API

Use one read cursor per current group membership, containing the last read message identifier and server timestamp. Add an additive database migration. Removing and readding a member creates a fresh cursor, consistent with current membership rotation behavior.

Add an authenticated read acknowledgement route accepting only a message identifier. Derive the reader identity from the authenticated session, validate that the reader is an active member of the same school and group, and accept only a visible message in that group. Compare messages by the existing `(createdAt, id)` ordering and update the cursor monotonically.

Expose receipts only for messages authored by the requesting user. Use a focused receipt query for the currently loaded outgoing message identifiers rather than repeatedly downloading and decrypting message ciphertext. Limit requested identifiers to the existing page size, enforce group membership and authorship on every request, and return member display name and server read time only to the message author.

While a conversation is focused, refresh receipt state on a modest interval. Stop polling on blur or background. Acknowledgements are idempotent and should be batched through the newest loaded message.

## Privacy and Security

Read names and times are activity metadata and are not end to end encrypted. The feature clearly limits access to the author of each message and never places plaintext in acknowledgement or receipt requests. All endpoints retain tenant, membership, message visibility, and author checks. Receipt data is removed through the existing membership and account deletion cleanup paths.

Do not infer delivery from push notification attempts. Do not return another user's read cursor in the inbox or to non authors. Do not expose read details for removed messages or messages outside the current group membership.

## Failure Behavior

If an acknowledgement fails, keep the conversation usable and retry on the next focused refresh. Do not show a message as read until the server confirms the cursor update. If receipt detail fetching fails, retain the last known safe state and offer a refresh path. If a user loses group membership, the existing group authorization behavior remains authoritative.

## Acceptance Criteria

1. Inbox and conversation layouts adapt from narrow iPhone widths to resized iPad and Mac windows, without clipped rows, composer, or receipts.
2. Inbox rows clearly distinguish unread groups and include readable avatar, title, preview, and time.
3. Outgoing messages show server accepted state and group read state without claiming delivery.
4. A member opening a conversation advances only their own read cursor monotonically through loaded messages.
5. Only the author of an outgoing message can fetch reader names and times for it.
6. Nonmembers, other schools, nonauthors, removed messages, malformed IDs, and stale acknowledgements cannot read or alter receipts.
7. Message ciphertext and decryption behavior are unchanged by the receipt feature.
8. Receipt polling runs only while a conversation is active and stops when it loses focus.
9. English and German labels, dark and light themes, touch targets, Dynamic Type reflow, and VoiceOver names remain usable.
10. Automated checks cover migration, tenant isolation, membership, authorship, monotonic cursor updates, deletion cleanup, client read acknowledgements, and receipt rendering.
11. Verify native behavior in the user's iPad app for Mac. Do not start an iPhone simulator for this feature.

## Out of Scope

Photo and video messages, voice notes, calls, presence or last seen, typing indicators, archive and spam folders, favorites, end user read receipt settings, and WhatsApp branding are not part of this release.

## Decision Needed

This design records the user's selected privacy behavior: reader names and times are visible only to the sender of each message. Confirm the rest of this specification before implementation begins.
