import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const thread = readFileSync(fileURLToPath(new URL('../app/chat/[groupId].tsx', import.meta.url)), 'utf8');

test('thread keeps composer in layout without reserving tab bar space', () => {
  assert.match(thread, /messageList:\s*\{[^}]*flex:\s*1[^}]*minHeight:\s*0/);
  assert.match(thread, /messageContent:\s*\{[^}]*flexGrow:\s*1[^}]*paddingBottom:\s*24/);
  assert.match(thread, /composerRegion:\s*\{[^}]*flexShrink:\s*0/);

  const listStart = thread.indexOf('<FlatList');
  const composerStart = thread.indexOf('styles.composerRegion', listStart);
  const surfaceEnd = thread.indexOf('</ChatSurface>', composerStart);
  assert.ok(listStart >= 0 && composerStart > listStart && surfaceEnd > composerStart,
    'the composer remains a sibling below the scrollable list inside the chat surface');
  assert.match(thread, /listRef\.current\?\.scrollToEnd\(\{ animated: false \}\)/);
});
