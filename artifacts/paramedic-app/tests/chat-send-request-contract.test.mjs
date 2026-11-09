import assert from 'node:assert/strict';
import sodium from 'libsodium-wrappers-sumo';
import test from 'node:test';

import { buildChatSendPayload, isValidChatSendPayload } from '../services/chatSendRequest.mjs';

test('ApiService chat send payload has the server contract keys and types', async () => {
  await sodium.ready;
  const key = sodium.randombytes_buf(sodium.crypto_secretbox_KEYBYTES);
  const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const plaintext = new TextEncoder().encode(JSON.stringify({ text: 'hey' }));
  const ciphertext = sodium.crypto_secretbox_easy(plaintext, nonce, key);
  const combined = new Uint8Array(nonce.length + ciphertext.length);
  combined.set(nonce);
  combined.set(ciphertext, nonce.length);
  const contentEncrypted = Buffer.from(combined).toString('base64');
  const body = buildChatSendPayload({
    clientMessageId: '3f585d0e-e9b2-4cbb-9a8f-34f79bb5a8ea',
    contentEncrypted,
    keyVersion: 7,
  });

  assert.deepEqual(Object.keys(body), ['clientMessageId', 'contentEncrypted', 'keyVersion']);
  assert.deepEqual(JSON.parse(JSON.stringify(body)), body);
  assert.equal(typeof body.clientMessageId, 'string');
  assert.equal(typeof body.contentEncrypted, 'string');
  assert.equal(typeof body.keyVersion, 'number');
  assert.equal(isValidChatSendPayload(body), true);
  assert.equal(contentEncrypted.length >= 72, true);
  assert.match(contentEncrypted, /^[A-Za-z0-9+/]+={0,2}$/);
});

test('chat send request validator rejects missing, extra, malformed, or stale contract fields', () => {
  const valid = {
    clientMessageId: '3f585d0e-e9b2-4cbb-9a8f-34f79bb5a8ea',
    contentEncrypted: 'A'.repeat(72),
    keyVersion: 1,
  };
  assert.equal(isValidChatSendPayload(valid), true);
  assert.equal(isValidChatSendPayload({ ...valid, content: 'plaintext' }), false);
  assert.equal(isValidChatSendPayload({ ...valid, keyVersion: 1.5 }), false);
  assert.equal(isValidChatSendPayload({ ...valid, contentEncrypted: 'short' }), false);
});
