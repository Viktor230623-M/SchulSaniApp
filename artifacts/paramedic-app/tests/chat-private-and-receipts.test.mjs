import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const inbox = readFileSync(fileURLToPath(new URL('app/(tabs)/chat/index.tsx', root)), 'utf8');
const thread = readFileSync(fileURLToPath(new URL('app/chat/[groupId].tsx', root)), 'utf8');
const api = readFileSync(fileURLToPath(new URL('services/ApiService.ts', root)), 'utf8');
const primitives = readFileSync(fileURLToPath(new URL('components/chat/ChatPrimitives.tsx', root)), 'utf8');

test('private chat and inbox filters are available to every chat member', () => {
  assert.match(inbox, /openPrivate\s*=\s*\(\)\s*=>\s*router\.push\("\/\(tabs\)\/chat\/new"\)/);
  assert.match(inbox, /"all", "unread", "direct", "groups"/);
  assert.match(api, /async getChatContacts\(\)/);
  assert.match(api, /async createDirectChat\(recipientId: string\)/);
  assert.match(api, /if \(data\.created\) chatKeyCache\.set/);
  assert.match(api, /async markChatRead\(groupId: string, messageIds: string\[\]\)/);
  assert.match(api, /async getChatReadReceipts\(/);
  assert.match(api, /messageIds=\$\{encodeURIComponent\(unique\.join\(","\)\)\}/);
});

test('read receipts are captured only after FlatList visibility threshold and show sender details', () => {
  assert.match(thread, /itemVisiblePercentThreshold:\s*60,\s*minimumViewTime:\s*500/);
  assert.match(thread, /item\.isMine \|\| item\.status !== "visible"/);
  assert.match(thread, /setInterval\(\(\) => \{ void refreshReceipts\(\); \},\s*15_000\)/);
  assert.match(thread, /reader\.name/);
  assert.match(thread, /reader\.readAt/);
});

test('admin header control uses the management visibility permission and removes the nonadmin slot', () => {
  assert.match(primitives, /canSeeManagement\(permissions\)/);
  assert.match(inbox, /\.\.\.\(canSeeAdmin \? \{ headerLeft: \(\) => <ManagementHeaderButton \/> \} : \{\}\)/,
    'regular members do not install a native headerLeft slot');
});
