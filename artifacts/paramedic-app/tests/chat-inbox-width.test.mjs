import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const chatIndex = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/index.tsx', import.meta.url)), 'utf8');

test('chat inbox content stretches to padded width while header and rows stay bounded and centered', () => {
  assert.doesNotMatch(chatIndex, /list:\s*\{[^}]*alignItems:\s*"center"/,
    'center alignment shrinks FlatList children to intrinsic width on narrow screens');
  assert.match(chatIndex, /list:\s*\{[^}]*alignItems:\s*"stretch"/,
    'list content should stretch across its available padded width');
  assert.match(chatIndex, /headerContent:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*920[^}]*alignSelf:\s*"center"/,
    'the heading content should fill narrow widths and remain centered on wide screens');
  assert.match(chatIndex, /conversationCard:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*920[^}]*alignSelf:\s*"center"/,
    'conversation rows should fill narrow widths and remain centered on wide screens');
});
