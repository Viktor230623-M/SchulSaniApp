import assert from 'node:assert/strict';
import test from 'node:test';

import { ChatHistoryApiError, describeChatHistoryError, isUnreadableChatMessageError } from '../services/chatHistoryErrors.mjs';

const tr = (key) => key;

test('a missing group key gives an actionable error', () => {
  assert.equal(describeChatHistoryError({ code: 'CHAT_KEY_UNAVAILABLE' }, tr), 'historyKeyUnavailable');
});

test('a required encryption setup is explained', () => {
  assert.equal(describeChatHistoryError({ code: 'CHAT_KEY_SETUP_REQUIRED' }, tr), 'historyKeySetupRequired');
});

test('a group key verification failure explains that the local key cannot open it', () => {
  assert.equal(describeChatHistoryError({ name: 'CryptoAuthenticationError' }, tr), 'historyKeyVerificationFailed');
  assert.equal(describeChatHistoryError({ name: 'CryptoDataError' }, tr), 'historyKeyVerificationFailed');
});

test('unknown network and server errors keep the generic retry guidance', () => {
  assert.equal(describeChatHistoryError(new Error('network down'), tr), 'error');
});

test('safe validation details explain history request failures without exposing raw server text', () => {
  const error = new ChatHistoryApiError(undefined, 'cursor: Chat history cursor is invalid.');
  assert.equal(describeChatHistoryError(error, tr), 'cursor: Chat history cursor is invalid.');
});

test('only message integrity and malformed payload failures are isolated per row', () => {
  assert.equal(isUnreadableChatMessageError({ name: 'CryptoAuthenticationError' }), true);
  assert.equal(isUnreadableChatMessageError({ name: 'CryptoDataError' }), true);
  assert.equal(isUnreadableChatMessageError(new SyntaxError('invalid payload')), true);
  assert.equal(isUnreadableChatMessageError(new Error('network down')), false);
});
