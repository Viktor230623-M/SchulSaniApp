import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

function loadDemoFetch() {
  const sourcePath = fileURLToPath(new URL('../services/demo/mockFetch.ts', import.meta.url));
  const compiled = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const users = [
    { id: 'demo-user', firstName: 'Demo', lastName: 'User', role: 'sanitaeter', permissions: ['roster.manage'] },
    { id: 'demo-peer', firstName: 'Alex', lastName: 'Beispiel', role: 'sanitaeter', permissions: [] },
    { id: 'demo-other', firstName: 'Mia', lastName: 'Beispiel', role: 'sanitaeter', permissions: [] },
    { id: 'demo-excluded', firstName: 'Sam', lastName: 'Beispiel', role: 'sanitaeter', permissions: [] },
  ];
  const requireStub = (path) => {
    if (path === '@/store/useAppStore') return { useAppStore: { getState: () => ({ language: 'en' }) } };
    if (path === '../crypto/encoding') return { toBase64: (value) => Buffer.from(value).toString('base64') };
    if (path === '../crypto/keyManager') return { setCryptoSession: () => {}, encryptJson: async (value) => `cipher:${JSON.stringify(value)}` };
    if (path === '../crypto/sodium') return { loadSodium: async () => ({
      crypto_box_keypair: () => ({ publicKey: Uint8Array.from([1, 2]), privateKey: Uint8Array.from([3, 4]) }),
      crypto_box_seal: (data) => data,
      randombytes_buf: (length) => new Uint8Array(length).fill(7),
    }) };
    if (path === './daten') return {
      BENACHRICHTIGUNGEN: [], EINSAETZE: [], ICH: { ...users[0], email: 'demo@example.test', schoolId: 'demo' },
      NEUIGKEITEN: [], PROTOKOLLE: [], ROLLEN: [], SCHICHTEN: [], TEAM: users,
    };
    throw new Error(`Unexpected import: ${path}`);
  };
  new Function('exports', 'require', compiled)(exports, requireStub);
  return exports;
}

test('demo chat API returns encrypted sample history and accepts encrypted sends', async () => {
  const previousFetch = globalThis.fetch;
  try {
    loadDemoFetch().installiereVorschau();
    const base = 'https://demo.test/api';
    const groupsResponse = await fetch(`${base}/chat/groups`);
    assert.equal(groupsResponse.ok, true);
    const groups = await groupsResponse.json();
    assert.equal(groups.length, 2);
    const activeGroup = groups.find((group) => group.keyVersion === 1);
    assert.ok(activeGroup);
    assert.equal(groups.find((group) => group.keyVersion === 0)?.id, 'demo-chat-history');
    assert.equal(typeof activeGroup.lastMessageEncrypted, 'string');

    const keyResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/key?keyVersion=1`);
    const keyEnvelope = await keyResponse.json();
    assert.equal(keyEnvelope.keyVersion, 1);
    assert.equal(typeof keyEnvelope.wrappedKey, 'string');
    assert.ok(keyEnvelope.wrappedKey.length > 0);
    const excludedKeyResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/key?keyVersion=1`, {
      headers: { 'x-demo-user-id': 'demo-excluded' },
    });
    assert.equal(excludedKeyResponse.status, 403);

    const setupResponse = await fetch(`${base}/chat/groups/demo-chat-history/key`, {
      method: 'POST',
      body: JSON.stringify({ keyVersion: 1, wrappedKeys: [{ userId: 'demo-user', wrappedKey: 'wrapped-by-client' }] }),
    });
    assert.deepEqual(await setupResponse.json(), { keyVersion: 1 });
    assert.deepEqual(await (await fetch(`${base}/chat/groups/demo-chat-history/key?keyVersion=1`)).json(), {
      keyVersion: 1, wrappedKey: 'wrapped-by-client',
    });

    const historyResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/messages`);
    const history = await historyResponse.json();
    assert.equal(history.messages[0].contentEncrypted, 'cipher:{"text":"Ich bin gleich beim Sanitätsraum."}');
    assert.equal(history.messages[0].keyVersion, 1);
    const excludedHistoryResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/messages`, {
      headers: { 'x-demo-user-id': 'demo-excluded' },
    });
    assert.equal(excludedHistoryResponse.status, 403);

    const sent = { clientMessageId: 'client-1', contentEncrypted: 'cipher:{"text":"Bin da."}', keyVersion: 1 };
    const excludedSendResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/messages`, {
      method: 'POST', headers: { 'x-demo-user-id': 'demo-excluded' }, body: JSON.stringify(sent),
    });
    assert.equal(excludedSendResponse.status, 403);
    const sendResponse = await fetch(`${base}/chat/groups/${activeGroup.id}/messages`, { method: 'POST', body: JSON.stringify(sent) });
    const sentMessage = await sendResponse.json();
    assert.equal(sentMessage.contentEncrypted, sent.contentEncrypted);
    assert.equal(sentMessage.keyVersion, 1);
    const reread = await (await fetch(`${base}/chat/groups/${activeGroup.id}/messages`)).json();
    assert.equal(reread.messages.at(-1).contentEncrypted, sent.contentEncrypted);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('demo chat API supports creating a group with caller generated wrapped keys', async () => {
  const previousFetch = globalThis.fetch;
  try {
    loadDemoFetch().installiereVorschau();
    const base = 'https://demo.test/api';
    const publicKeys = await (await fetch(`${base}/crypto/keys`)).json();
    assert.equal(publicKeys.keys.length, 4);
    const groupResponse = await fetch(`${base}/chat/groups`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Neue Gruppe', memberIds: ['demo-user', 'demo-peer'], wrappedKeys: publicKeys.keys.map(({ userId }) => ({ userId, wrappedKey: 'wrapped-by-client' })) }),
    });
    const group = await groupResponse.json();
    assert.equal(group.title, 'Neue Gruppe');
    assert.equal(group.keyVersion, 1);
    assert.equal(group.memberCount, 2);
    assert.equal((await (await fetch(`${base}/chat/groups`)).json()).some((item) => item.id === group.id), true);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
