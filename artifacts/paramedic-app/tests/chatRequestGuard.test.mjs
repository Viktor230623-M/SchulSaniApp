import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatRequestGuard } from '../services/chatRequestGuard.mjs';

test('a late history response cannot replace the newly selected group messages', async () => {
  const guard = createChatRequestGuard();
  let resolveFirst;
  const firstResponse = new Promise((resolve) => { resolveFirst = resolve; });
  const displayed = [];

  const applyResponse = async (response) => {
    const request = guard.begin();
    const value = await response;
    if (guard.isCurrent(request)) displayed.push(value);
  };

  const firstRequest = applyResponse(firstResponse);
  guard.invalidate();
  await applyResponse(Promise.resolve('group B'));
  resolveFirst('group A');
  await firstRequest;

  assert.deepEqual(displayed, ['group B']);
});
