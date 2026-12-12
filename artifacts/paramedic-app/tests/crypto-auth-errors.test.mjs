import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadCommonJs } from './loadCommonJs.mjs';
import ts from 'typescript';

const sourcePath = fileURLToPath(new URL('../services/crypto/keyManager.ts', import.meta.url));

function loadKeyManager(openSecretbox, openSealedBox) {
  const source = readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const sodium = {
    loadSodium: async () => ({
      crypto_secretbox_NONCEBYTES: 24,
      crypto_secretbox_open_easy: openSecretbox,
      crypto_box_seal_open: openSealedBox,
    }),
  };
  const encoding = {
    fromBase64: (value) => {
      if (value === 'malformed') throw new TypeError('Invalid character');
      return Uint8Array.from(Buffer.from(value, 'base64'));
    },
    toBase64: () => '',
    utf8ToBytes: () => new Uint8Array(),
    bytesToUtf8: () => '',
  };
  const cryptoErrors = {
    CryptoAuthenticationError: class CryptoAuthenticationError extends Error {
      constructor() { super(); this.name = 'CryptoAuthenticationError'; }
    },
    CryptoDataError: class CryptoDataError extends Error {
      constructor() { super(); this.name = 'CryptoDataError'; }
    },
  };
  const mockedRequire = (id) => {
    if (id === './sodium') return sodium;
    if (id === './encoding') return encoding;
    if (id === './cryptoErrors') return cryptoErrors;
    if (id === '@react-native-async-storage/async-storage' || id === 'expo-crypto') return {};
    throw new Error(`Unexpected import: ${id}`);
  };
  return loadCommonJs(compiled, sourcePath, mockedRequire);
}

const encoded = (length) => Buffer.alloc(length).toString('base64');

test('secretbox authentication failures become typed auth errors only', async () => {
  const api = loadKeyManager(
    () => { throw new Error('wrong secret key for the given ciphertext'); },
    () => new Uint8Array(),
  );

  await assert.rejects(api.decryptWithKey(encoded(40), new Uint8Array(32)), { name: 'CryptoAuthenticationError' });

  const nativeApi = loadKeyManager(
    () => { throw new Error('[react-native-libsodium][crypto_secretbox_open_easy] crypto_secretbox_open_easy failed'); },
    () => new Uint8Array(),
  );
  await assert.rejects(nativeApi.decryptWithKey(encoded(40), new Uint8Array(32)), { name: 'CryptoAuthenticationError' });
});

test('malformed secretbox input and unrelated sodium failures keep distinct errors', async () => {
  const sodiumFailure = new TypeError('invalid key length');
  const api = loadKeyManager(() => { throw sodiumFailure; }, () => new Uint8Array());

  await assert.rejects(api.decryptWithKey('malformed', new Uint8Array(32)), { name: 'CryptoDataError' });
  await assert.rejects(api.decryptWithKey(encoded(39), new Uint8Array(32)), { name: 'CryptoDataError' });
  await assert.rejects(api.decryptWithKey(encoded(40), new Uint8Array(32)), (cause) => cause === sodiumFailure);
});

test('sealed box auth failures are normalized while malformed and operational failures are preserved', async () => {
  const keypair = { publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) };
  const authApi = loadKeyManager(() => new Uint8Array(), () => { throw new Error('incorrect key pair for the given ciphertext'); });
  await assert.rejects(authApi.unwrapDek(encoded(48), keypair), { name: 'CryptoAuthenticationError' });

  const nativeAuthApi = loadKeyManager(() => new Uint8Array(), () => {
    throw new Error('[react-native-libsodium][crypto_box_seal_open] crypto_box_seal_open failed');
  });
  await assert.rejects(nativeAuthApi.unwrapDek(encoded(48), keypair), { name: 'CryptoAuthenticationError' });

  const sodiumFailure = new TypeError('invalid publicKey length');
  const operationalApi = loadKeyManager(() => new Uint8Array(), () => { throw sodiumFailure; });
  await assert.rejects(operationalApi.unwrapDek('malformed', keypair), { name: 'CryptoDataError' });
  await assert.rejects(operationalApi.unwrapDek(encoded(47), keypair), { name: 'CryptoDataError' });
  await assert.rejects(operationalApi.unwrapDek(encoded(48), keypair), (cause) => cause === sodiumFailure);
});

test('native sodium loader rejects a JS package without installed JSI bindings', async () => {
  const filename = fileURLToPath(new URL('../services/crypto/sodium.ts', import.meta.url));
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const previous = globalThis.jsi_crypto_pwhash;
  try {
    delete globalThis.jsi_crypto_pwhash;
    const api = loadCommonJs(compiled, filename, (id) => {
      if (id === 'react-native') return { Platform: { OS: 'ios' } };
      if (id === './cryptoErrors') return { NativeCryptoUnavailableError: class NativeCryptoUnavailableError extends Error {
        constructor() { super(); this.name = 'NativeCryptoUnavailableError'; }
      } };
      if (id === 'react-native-libsodium') return { ready: Promise.resolve(), crypto_secretbox_NONCEBYTES: 24 };
      throw new Error(`Unexpected import: ${id}`);
    });
    await assert.rejects(api.loadSodium(), { name: 'NativeCryptoUnavailableError' });
  } finally {
    if (previous === undefined) delete globalThis.jsi_crypto_pwhash;
    else globalThis.jsi_crypto_pwhash = previous;
  }
});
