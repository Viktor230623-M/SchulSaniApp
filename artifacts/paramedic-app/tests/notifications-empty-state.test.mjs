import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const screenPath = fileURLToPath(new URL('../app/(tabs)/news/notifications.tsx', import.meta.url));
const source = readFileSync(screenPath, 'utf8');

test('high priority notifications do not show the all clear empty state', () => {
  assert.match(source, /ListEmptyComponent=\{[\s\S]*?normal\.length\s*===\s*0\s*&&\s*highPriority\.length\s*===\s*0[\s\S]*?\}/);
});

test('notification load failure suppresses the success empty state when the cache is empty', () => {
  assert.match(source, /normal\.length\s*===\s*0\s*&&\s*highPriority\.length\s*===\s*0\s*&&\s*!loadError/);
});

test('read high priority notifications stay in the normal list', () => {
  const filterExpression = source.match(/const normal = safeNotifications\.filter\(([^;]+)\);/)?.[1];
  assert.ok(filterExpression, 'normal notification filter is present');
  const includeInNormalList = new Function('n', `return (${filterExpression})(n)`);
  const cases = [
    { notification: { id: 'read-high', priority: 'high', isRead: true }, expected: true },
    { notification: { id: 'unread-high', priority: 'high', isRead: false }, expected: false },
    { notification: { id: 'read-normal', priority: 'normal', isRead: true }, expected: true },
    { notification: { id: 'unread-normal', priority: 'normal', isRead: false }, expected: true },
  ];

  for (const { notification, expected } of cases) {
    assert.equal(includeInNormalList(notification), expected, notification.id);
  }
});
