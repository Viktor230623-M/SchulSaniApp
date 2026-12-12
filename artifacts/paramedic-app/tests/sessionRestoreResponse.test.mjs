import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadCommonJs } from './loadCommonJs.mjs';
import ts from 'typescript';

const sourcePath = fileURLToPath(new URL('../services/sessionRestoreResponse.ts', import.meta.url));

function loadParser() {
  const source = readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return loadCommonJs(compiled, sourcePath).parseSessionRestoreResponse;
}

test('an expired or absent session is the only response classified as anonymous', async () => {
  const parse = loadParser();
  let bodyRead = false;

  const result = await parse({
    status: 401,
    ok: false,
    json: async () => { bodyRead = true; return {}; },
  });

  assert.equal(result, null);
  assert.equal(bodyRead, false);
});

test('a server failure stays retryable instead of becoming anonymous', async () => {
  const parse = loadParser();

  await assert.rejects(
    parse({ status: 503, ok: false, json: async () => ({ error: 'unavailable' }) }),
    /session restore/i,
  );
});

test('a successful response with invalid JSON stays retryable', async () => {
  const parse = loadParser();

  await assert.rejects(
    parse({ status: 200, ok: true, json: async () => { throw new Error('invalid json'); } }),
    /session restore/i,
  );
});

test('a successful response must contain the complete session projection', async () => {
  const parse = loadParser();

  await assert.rejects(parse({ status: 200, ok: true, json: async () => ({ token: 'token' }) }), /session restore/i);
  await assert.rejects(parse({ status: 200, ok: true, json: async () => ({ user: {}, permissions: [] }) }), /session restore/i);
});

test('a valid session response returns the token and user projection', async () => {
  const parse = loadParser();
  const response = {
    status: 200,
    ok: true,
    json: async () => ({
      token: 'session-token',
      user: { id: 'user-1', role: 'sanitaeter' },
      permissions: ['missions.view'],
    }),
  };

  assert.deepEqual(await parse(response), {
    token: 'session-token',
    user: { id: 'user-1', role: 'sanitaeter' },
    permissions: ['missions.view'],
  });
});
