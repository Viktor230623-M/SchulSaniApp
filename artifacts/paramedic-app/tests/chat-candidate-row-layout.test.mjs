import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const primitives = readFileSync(fileURLToPath(new URL('../components/chat/ChatPrimitives.tsx', import.meta.url)), 'utf8');
const create = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/create.tsx', import.meta.url)), 'utf8');
const members = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/[groupId]/members.tsx', import.meta.url)), 'utf8');

test('chat candidate rows fill the available width in both centered selection lists', () => {
  assert.match(primitives, /candidateRow:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*760[^}]*alignSelf:\s*"stretch"/);
  assert.match(create, /renderItem=\{\(\{ item \}\) => <ChatCandidateRow/);
  assert.match(members, /renderItem=\{\(\{ item \}\) => <ChatCandidateRow/);
  assert.match(create, /list:\s*\{[^}]*alignItems:\s*"center"/);
  assert.match(members, /list:\s*\{[^}]*alignItems:\s*"center"/);
});
