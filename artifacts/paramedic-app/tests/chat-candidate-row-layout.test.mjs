import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const primitives = readFileSync(fileURLToPath(new URL('../components/chat/ChatPrimitives.tsx', import.meta.url)), 'utf8');
const create = readFileSync(fileURLToPath(new URL('../app/chat/create-group.tsx', import.meta.url)), 'utf8');
const legacyCreate = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/create.tsx', import.meta.url)), 'utf8');
const inbox = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/index.tsx', import.meta.url)), 'utf8');
const members = readFileSync(fileURLToPath(new URL('../app/chat/[groupId]/members.tsx', import.meta.url)), 'utf8');

test('chat candidate lists stretch while keeping wide layouts bounded', () => {
  assert.match(primitives, /candidateRow:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*760[^}]*alignSelf:\s*"stretch"/);
  for (const screen of [create, members]) {
    assert.match(screen, /list:\s*\{[^}]*alignItems:\s*"stretch"/);
    assert.match(screen, /rowContainer:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*760[^}]*alignSelf:\s*"center"/);
    assert.match(screen, /renderItem=\{\(\{ item \}\) => <View style=\{styles\.rowContainer\}><ChatCandidateRow/);
  }
});

test('group creation opens on the conversation stack instead of inside the tab navigator', () => {
  assert.match(inbox, /router\.push\("\/chat\/create-group"\)/);
  assert.match(legacyCreate, /<Redirect href="\/chat\/create-group"\s*\/>/);
  assert.match(create, /useStackPagePadding\(\)/);
  assert.doesNotMatch(create, /useTabListPadding/);
});

test('a failed creation retries creation with a specific label', () => {
  assert.match(create, /createError \? <ChatError[^\n]*onRetry=\{\(\) => void create\(\)\} retryLabel=\{tr\("retryCreate"\)\}/);
});
