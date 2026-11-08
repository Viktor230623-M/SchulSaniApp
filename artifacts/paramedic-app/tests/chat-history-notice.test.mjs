import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const i18n = readFileSync(fileURLToPath(new URL('../constants/i18n.ts', import.meta.url)), 'utf8');
const members = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/[groupId]/members.tsx', import.meta.url)), 'utf8');
const chatIndex = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/index.tsx', import.meta.url)), 'utf8');
const details = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/[groupId]/details.tsx', import.meta.url)), 'utf8');
const thread = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/[groupId].tsx', import.meta.url)), 'utf8');

test('chat member management explains encrypted history access in German and English', () => {
  const translations = [...i18n.matchAll(/membersHistoryNotice:\s*"([^"]+)"/g)].map((match) => match[1]);

  assert.equal(translations.length, 2, 'German and English translations are required');
  assert.ok(translations.every((value) => value.length > 0));
  assert.match(members, /tr\("membersHistoryNotice"\)/);
});

test('chat retention notice describes the proposal and pending external review', () => {
  const notices = [...i18n.matchAll(/retentionNotice:\s*"([^"]+)"/g)].map((match) => match[1]);

  assert.equal(notices.length, 2, 'German and English notices are required');
  assert.ok(notices.every((value) => /indefinitely|unbegrenzt/.test(value)));
  assert.ok(notices.every((value) => /review|Prüfung/.test(value)));
  assert.ok(notices.every((value) => /not legal approval|keine rechtliche Freigabe/.test(value)));
  assert.match(chatIndex, /tr\("retentionNotice"\)/);
});

test('chat encryption copy reflects whether the group key is configured', () => {
  const unencryptedNotices = [...i18n.matchAll(/unencryptedNotice:\s*"([^"]+)"/g)].map((match) => match[1]);
  const unencryptedHints = [...i18n.matchAll(/firstMessageHintUnencrypted:\s*"([^"]+)"/g)].map((match) => match[1]);

  assert.equal(unencryptedNotices.length, 2, 'German and English unencrypted notices are required');
  assert.ok(unencryptedNotices.every((value) => /nicht Ende zu Ende verschlüsselt|not end to end encrypted/.test(value)));
  assert.ok(unencryptedNotices.every((value) => /Gruppenleitung|group admin/.test(value)));
  assert.equal(unencryptedHints.length, 2, 'German and English unencrypted hints are required');
  assert.ok(unencryptedHints.every((value) => /Gruppenleitung|group admin/.test(value)));
  assert.match(details, /group\.keyVersion > 0 \? "encryptedNotice" : "unencryptedNotice"/);
  assert.match(thread, /group\.keyVersion > 0 \? "firstMessageHint" : "firstMessageHintUnencrypted"/);
});
