import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatSendGuard } from '../components/chat/chatSendGuard.mjs';

test('a send response is only applied to the group that started it', () => {
  const guard = createChatSendGuard();
  const request = guard.begin('group-a');

  assert.equal(guard.isCurrent(request, 'group-a'), true);
  assert.equal(guard.isCurrent(request, 'group-b'), false);
});

test('a later send invalidates an earlier response', () => {
  const guard = createChatSendGuard();
  const first = guard.begin('group-a');
  const second = guard.begin('group-a');

  assert.equal(guard.isCurrent(first, 'group-a'), false);
  assert.equal(guard.isCurrent(second, 'group-a'), true);
});

test('navigation invalidates an in flight send response', () => {
  const guard = createChatSendGuard();
  const request = guard.begin('group-a');
  guard.invalidate();

  assert.equal(guard.isCurrent(request, 'group-a'), false);
});
