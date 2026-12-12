import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { loadCommonJs } from './loadCommonJs.mjs';

const filename = fileURLToPath(new URL('../services/crypto/secureStore.ts', import.meta.url));
const source = readFileSync(filename, 'utf8');

function loadStore() {
  const calls = [];
  const preferences = new Map();
  const secureStore = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
    setItemAsync: async (...args) => { calls.push(['set', ...args]); },
    getItemAsync: async (...args) => { calls.push(['get', ...args]); return 'saved-key'; },
    deleteItemAsync: async (...args) => { calls.push(['delete', ...args]); },
  };
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = loadCommonJs(compiled, filename, (id) => {
    if (id === 'react-native') return { Platform: { OS: 'ios' } };
    if (id === '@react-native-async-storage/async-storage') return { default: {
      getItem: async (key) => preferences.get(key) ?? null,
      setItem: async (key, value) => { preferences.set(key, value); },
      removeItem: async (key) => { preferences.delete(key); },
    } };
    if (id === 'expo-crypto') return {
      CryptoDigestAlgorithm: { SHA256: 'SHA256' },
      digestStringAsync: async () => 'a'.repeat(64),
    };
    if (id === 'expo-secure-store') return secureStore;
    if (id === './keyMaterialStorageKey') return { keyMaterialStorageKey: () => 'cached-material' };
    throw new Error(`Unexpected import: ${id}`);
  });
  return { api, calls };
}

test('saved KEK requires biometrics for write and read', async () => {
  const { api, calls } = loadStore();
  await api.writeBiometricUnlockKey('account', 'saved-key', 'Face ID prompt');
  assert.equal(await api.readBiometricUnlockKey('account', 'Face ID prompt'), 'saved-key');
  assert.deepEqual(calls.map((call) => call[0]), ['set', 'get']);
  assert.equal(calls[0][3].requireAuthentication, true);
  assert.equal(calls[0][3].keychainAccessible, 'device-only');
  assert.equal(calls[1][2].requireAuthentication, true);
  assert.equal(calls[1][2].authenticationPrompt, 'Face ID prompt');
});

