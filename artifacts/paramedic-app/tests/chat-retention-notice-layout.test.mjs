import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const chatIndex = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat/index.tsx', import.meta.url)), 'utf8');

test('retention notice and copy stretch across the bounded chat list width', () => {
  assert.match(chatIndex, /retentionNotice:\s*\{[^}]*width:\s*"100%"[^}]*maxWidth:\s*920[^}]*alignSelf:\s*"stretch"/);
  assert.match(chatIndex, /noticeRow:\s*\{[^}]*width:\s*"100%"[^}]*alignSelf:\s*"stretch"/);
  assert.match(chatIndex, /noticeText:\s*\{[^}]*flex:\s*1[^}]*flexShrink:\s*1[^}]*minWidth:\s*0/);
  assert.match(chatIndex, /<Text style=\{\[styles\.noticeText,[^\]]+\]\}>\{tr\("retentionNotice"\)\}<\/Text>/);
});
