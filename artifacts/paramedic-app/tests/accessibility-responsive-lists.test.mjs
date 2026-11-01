import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const source = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const reports = source('../app/(tabs)/reports/index.tsx');
const absences = source('../app/(tabs)/duty/absences.tsx');
const notifications = source('../app/(tabs)/news/notifications.tsx');
const manage = source('../app/(tabs)/manage/index.tsx');

test('report filters wrap instead of overflowing narrow layouts', () => {
  assert.match(reports, /filterRow:\s*\{[^}]*flexWrap:\s*"wrap"/);
});

test('absence requester name can shrink beside a fixed status badge', () => {
  assert.match(absences, /name:\s*\{[^}]*flexShrink:\s*1[^}]*minWidth:\s*0/);
  assert.match(absences, /badge:\s*\{[^}]*flexShrink:\s*0/);
});

test('notification load errors are announced and retry is explicitly named', () => {
  assert.match(notifications, /<View accessibilityRole="alert"[^>]*>[\s\S]*?<Pressable onPress=\{load\} accessibilityRole="button" accessibilityLabel=\{t\("common\.retry", lang\)\}/);
  assert.match(notifications, /retryButton:\s*\{[^}]*minWidth:\s*44[^}]*minHeight:\s*44/);
  assert.match(notifications, /loadErrorText:\s*\{[^}]*flexShrink:\s*1/);
});

test('manage destinations announce both their title and description', () => {
  assert.match(manage, /accessibilityRole="button"\s+accessibilityLabel=\{`\$\{e\.title\}\. \$\{e\.desc\}`\}/);
});
