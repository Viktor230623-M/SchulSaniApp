import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const i18n = readFileSync(fileURLToPath(new URL('../constants/i18n.ts', import.meta.url)), 'utf8');
const chat = readFileSync(fileURLToPath(new URL('../app/(tabs)/chat.tsx', import.meta.url)), 'utf8');

test('chat member management explains encrypted history access in German and English', () => {
  const translations = [...i18n.matchAll(/membersHistoryNotice:\s*"([^"]+)"/g)].map((match) => match[1]);

  assert.equal(translations.length, 2, 'German and English translations are required');
  assert.ok(translations.every((value) => value.length > 0));
  assert.match(chat, /membersOpen\s*\?\s*<Text[^>]*accessibilityRole="text"[^>]*>\{tr\("membersHistoryNotice"\)\}<\/Text>/s);
});
