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

test('the outgoing bubble opens message info without enlarging the metadata row', () => {
  assert.match(thread, /accessibilityRole="button"[\s\S]*?accessibilityHint=\{tr\("receiptStatusHint"\)\}[\s\S]*?onPress=\{\(\) => setReceiptMessage\(item\)\}[\s\S]*?style=\{bubbleStyle\}/);
  assert.doesNotMatch(thread, /receiptAction:\s*\{[^}]*minHeight:\s*44/);
  assert.match(thread, /<Text style=\{\[styles\.timestamp,[\s\S]*?\{timestamp\}<\/Text>\s*\{receiptStatus \? <Text/);
});

test('solo group members can be added even after messages exist', () => {
  const prompt = thread.indexOf('styles.soloBanner');
  const list = thread.indexOf('<FlatList\n');
  assert.ok(prompt >= 0 && prompt < list, 'the prompt is outside the list empty state');
  assert.match(thread, /group\.conversationType !== "direct" && group\.memberCount === 1/);
  assert.match(thread, /styles\.soloBannerAction[\s\S]*?tr\("selectMembers"\)/);
});
