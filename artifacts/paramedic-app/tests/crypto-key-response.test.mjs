import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const sourcePath = fileURLToPath(new URL('../services/crypto/cryptoKeyResponse.ts', import.meta.url));

function loadParser() {
  const source = readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', compiled)(exports);
  return { ...exports };
}

test('only an explicit successful absence selects first time key setup', async () => {
  const { parseCryptoKeyStatusResponse: parse } = loadParser();
  assert.deepEqual(await parse({ ok: true, json: async () => ({ hasKeypair: false }) }), { hasKeypair: false });
  await assert.rejects(parse({ ok: false, json: async () => ({ hasKeypair: false }) }), /load/i);
  await assert.rejects(parse({ ok: true, json: async () => ({}) }), /incomplete/i);
});

test('an existing key status requires complete key material', async () => {
  const { parseCryptoKeyStatusResponse: parse } = loadParser();
  await assert.rejects(parse({ ok: true, json: async () => ({ hasKeypair: true }) }), /incomplete/i);
  assert.deepEqual(
    await parse({ ok: true, json: async () => ({ hasKeypair: true, publicKey: 'pub', encryptedPrivateKey: 'cipher', saltEnc: 'salt' }) }),
    { hasKeypair: true, publicKey: 'pub', encryptedPrivateKey: 'cipher', saltEnc: 'salt' },
  );
});

test('server and malformed status responses keep crypto protected for retry', async () => {
  const { resolveCryptoLockedState } = loadParser();
  const isUnlocked = () => false;

  assert.equal(await resolveCryptoLockedState({ ok: false, json: async () => ({ hasKeypair: false }) }, isUnlocked), true);
  assert.equal(await resolveCryptoLockedState({ ok: true, json: async () => { throw new Error('invalid json'); } }, isUnlocked), true);
  assert.equal(await resolveCryptoLockedState({ ok: true, json: async () => ({}) }, isUnlocked), true);
});

test('the unlock screen keeps key lookup failure retryable and separate from setup', () => {
  const screen = readFileSync(fileURLToPath(new URL('../app/entsperren.tsx', import.meta.url)), 'utf8');
  assert.match(screen, /"loading" \| "present" \| "legacy" \| "absent" \| "error"/);
  assert.match(screen, /setKeyStatus\("error"\)/);
  assert.match(screen, /keyStatus === "error" \? \([\s\S]*?setKeyLookupRetry/);
  assert.match(screen, /keyStatus === "absent" \? t\("crypto.setupButton"/);
});
