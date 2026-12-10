import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const chatIndex = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/index.tsx', import.meta.url)), 'utf8');
const contactPicker = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/new.tsx', import.meta.url)), 'utf8');

test('chat inbox resizes to the current window and stays bounded on wide screens', () => {
  assert.doesNotMatch(chatIndex, /list:\s*\{[^}]*alignItems:\s*"center"/,
    'center alignment shrinks FlatList children to intrinsic width on narrow screens');
  assert.match(chatIndex, /list:\s*\{[^}]*alignItems:\s*"stretch"/,
    'list content should stretch across its available padded width');
  assert.match(chatIndex, /useWindowDimensions/);
  assert.match(chatIndex, /width < 720 \? undefined : Math\.min\(1100, width - 48\)/,
    'phone content should fill its viewport and larger windows should use a centered readable width');
  assert.match(chatIndex, /headerContent:\s*\{[^}]*width:\s*"100%"[^}]*alignSelf:\s*"center"/);
  assert.match(chatIndex, /maxWidth:\s*responsiveMaxWidth/,
    'conversation rows should resize when the app window changes size');
});

test('new chat bounds the header and contact rows to the same centered width', () => {
  assert.match(contactPicker, /content:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*760[^}]*alignSelf:\s*"center"/);
  assert.match(contactPicker, /ListHeaderComponent=\{<View style=\{\[styles\.content, styles\.header\]\}/);
  assert.match(contactPicker, /styles\.content, styles\.row/);
});
