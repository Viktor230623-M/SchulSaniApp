# Secure Chat Rollout

Date: 2026-10-24

## Production state

Migration 0035 is applied to production. The migration was rehearsed on a restored copy of a fresh production backup before it was applied. The production history now has 39 rows and ends at `1792875536521`.

Production currently has one chat group and two messages. Both messages still have their original plaintext value. The API and database are ready to encrypt them from a current group manager device. No message content was read during deployment.

The API serves ciphertext only from the normal message route. A group manager with `roster.manage` can use the migration route to fetch old messages for that group. The client encrypts each message locally and replaces its plaintext value. New members cannot be added while any old plaintext message remains.

## Group manager steps

1. Install the internal TestFlight build that contains secure chat.
2. Sign in and unlock the app encryption key.
3. Open each assigned group and check that its member list is correct.
4. Set up encryption if the group does not have a key yet.
5. Choose **Encrypt older messages** and confirm. The device downloads old messages for this group, encrypts them locally, and submits each replacement.
6. Refresh the group. The old message count should reach zero and existing history should decrypt normally.

The migration includes rows already marked `removed` so their retained plaintext is encrypted too. The client does not render those messages, and encryption preserves their `removed` status and moderation timestamps.

Only current members receive the group key. When the membership changes, the manager device generates a new group key and wraps it to every member in the resulting roster. The server rejects a membership change while plaintext history remains.

## Verify without reading message content

Run this query on production after the device migration:

```sql
SELECT count(*) AS legacy_plaintext_messages
FROM chat_messages
WHERE content IS NOT NULL;
```

The expected result is zero. Keep message and group counts unchanged. Do not use a query that selects `content` or `encrypted_content` values. Keep retention and purge decisions separate. No retention period is approved.

## Recovery and limits

The pre migration backup is stored encrypted at `/var/backups/schulsani/pre-chat-e2ee-20261024-230912.dump.gpg`. Its decrypted archive was restored to a temporary database, migration 0035 was applied there, and the temporary database and plaintext working copies were removed. The restore preserved the two legacy messages and the two nonempty patient information fields.

The server cannot restore a group key. Existing group members must retain their private keys or complete the documented key recovery process. This design does not provide forward secrecy for messages already decrypted by a former member. The first public key contact is trust on first use, so administrators should verify key changes out of band.

The TestFlight build remains internal. No public App Store release is authorized.
