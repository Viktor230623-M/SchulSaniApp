import assert from 'node:assert/strict';
import test from 'node:test';

import { describeChatRequestFailure, describeChatSendFailure, describeChatSendValidationError } from '../services/chatValidationErrors.mjs';

test('shows safe path and message for encrypted payload validation', () => {
  assert.equal(
    describeChatSendValidationError({
      details: [{ path: 'contentEncrypted', message: 'String must contain at least 72 character(s)' }],
    }),
    'contentEncrypted: Ciphertext is too short.',
  );
});

test('maps server details to safe messages without echoing submitted values or ciphertext', () => {
  const secret = 'eyJjaXBoZXJ0ZXh0IjoiU0VDUkVUX1BBWUxPQUQifQ==';
  const error = describeChatSendValidationError({
    error: 'bad request ' + secret,
    details: [
      { path: 'contentEncrypted', message: 'Invalid value ' + secret + ' in body' },
      { path: 'keyVersion', message: 'Expected number, received string' },
      { path: 'headers.authorization', message: 'Invalid token value' },
      { path: 'body.content', message: 'Invalid plaintext value' },
    ],
  });

  assert.equal(error, 'contentEncrypted: Encrypted message is invalid. · keyVersion: Chat key version is invalid.');
  assert.equal(error.includes(secret), false);
  assert.equal(error.includes('authorization'), false);
  assert.equal(error.includes('plaintext'), false);
});

test('returns null when a response has no supported validation details', () => {
  assert.equal(describeChatSendValidationError({ details: [{ path: 'unknown', message: 'private value' }] }), null);
  assert.equal(describeChatSendValidationError({ details: 'not an array' }), null);
});

test('never returns raw server error copy when validation details are missing', () => {
  const secret = 'ciphertext-value-or-auth-token';
  assert.equal(
    describeChatSendFailure({ error: `server echoed ${secret}` }),
    'Nachricht konnte nicht gesendet werden.',
  );
  assert.equal(describeChatSendFailure({ error: secret, details: [] }), 'Nachricht konnte nicht gesendet werden.');
  assert.equal(
    describeChatSendFailure({ code: 'CHAT_KEY_VERSION_CONFLICT', error: secret }),
    'Der Chat-Schlüssel wurde aktualisiert. Lade den Chat neu und versuche es erneut.',
  );
});

test('general chat requests expose only allowlisted validation field names', () => {
  assert.equal(
    describeChatRequestFailure({ error: 'Validation failed', details: [{ path: 'cursor', message: 'too long' }] }, 'Chat request failed.'),
    'cursor: Chat history cursor is invalid.',
  );
  assert.equal(
    describeChatRequestFailure({ error: 'Validation failed', details: [{ path: 'secretField', message: 'private value' }] }, 'Chat request failed.'),
    'Chat request failed.',
  );
  assert.equal(
    describeChatRequestFailure({ error: 'Validation failed' }, 'Chat request failed.'),
    'Chat request failed.',
  );
});
