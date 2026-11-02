import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const screenPath = fileURLToPath(new URL('../app/(tabs)/news/notifications.tsx', import.meta.url));
const source = readFileSync(screenPath, 'utf8');
const i18n = readFileSync(fileURLToPath(new URL('../constants/i18n.ts', import.meta.url)), 'utf8');

test('high priority notifications do not show the all clear empty state', () => {
  assert.match(source, /ListEmptyComponent=\{[\s\S]*?normal\.length\s*===\s*0\s*&&\s*highPriority\.length\s*===\s*0[\s\S]*?\}/);
});

test('notification load failure suppresses the success empty state when the cache is empty', () => {
  assert.match(source, /normal\.length\s*===\s*0\s*&&\s*highPriority\.length\s*===\s*0\s*&&\s*!loadError/);
});

test('notification empty state waits for the initial fetch', () => {
  assert.match(source, /const \[initialLoadComplete, setInitialLoadComplete\] = useState\(false\)/);
  assert.match(source, /setInitialLoadComplete\(true\)/);
  assert.match(source, /notificationsLoading\s*\|\|\s*!initialLoadComplete\s*\?/);
});

test('Error and non-Error notification load failures use the same localized copy', () => {
  const load = source.slice(source.indexOf('  async function load()'), source.indexOf('\n  async function onRefresh()'));
  assert.match(load, /catch \{\s*setLoadError\(t\("notifications\.loadError", lang\)\);/);
  assert.doesNotMatch(load, /err\.message|instanceof Error/);
  assert.equal((i18n.match(/loadError: "(?:Benachrichtigungen konnten nicht geladen werden|Could not load notifications)"/g) ?? []).length, 2);
});

test('mark all read failures are caught and announced in both languages', () => {
  const handler = source.slice(source.indexOf('  async function handleMarkAllRead()'), source.indexOf('\n  const user ='));
  assert.match(handler, /await ApiService\.markAllNotificationsRead\(\);[\s\S]*?catch \{\s*setMarkAllError\(true\);/);
  assert.match(source, /markAllError\s*&&\s*\([\s\S]*?accessibilityRole="alert"[\s\S]*?notifications\.markAllFailed/);
  assert.equal((i18n.match(/markAllFailed: "(?:Benachrichtigungen konnten nicht als gelesen markiert werden|Could not mark notifications as read)/g) ?? []).length, 2);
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
