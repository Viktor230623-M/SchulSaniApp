import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadCommonJs } from './loadCommonJs.mjs';
import ts from 'typescript';

const sourcePath = fileURLToPath(new URL('../services/crypto/dekResponse.ts', import.meta.url));

function loadParser() {
  const source = readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return loadCommonJs(compiled, sourcePath).parseDekWrapResponse;
}

test('a failed DEK read fails closed without consuming its body', async () => {
  const parse = loadParser();
  let bodyRead = false;

  await assert.rejects(
    parse({ ok: false, json: async () => { bodyRead = true; return { latestVersion: null, wraps: [] }; } }),
    /load/i,
  );
  assert.equal(bodyRead, false);
});

test('an explicit empty DEK response is distinct from a failed read', async () => {
  const parse = loadParser();
  assert.deepEqual(
    await parse({ ok: true, json: async () => ({ latestVersion: null, wraps: [] }) }),
    { latestVersion: null, wraps: [] },
  );
});

test('malformed DEK versions and wraps are rejected', async () => {
  const parse = loadParser();

  await assert.rejects(parse({ ok: true, json: async () => ({ wraps: [] }) }), /invalid|incomplete/i);
  await assert.rejects(parse({ ok: true, json: async () => ({ latestVersion: 0, wraps: [] }) }), /invalid|incomplete/i);
  await assert.rejects(parse({ ok: true, json: async () => ({ latestVersion: null, wraps: [{ dekVersion: 1 }] }) }), /invalid|incomplete/i);
});

test('the API service requires the validated authoritative version before creating or rotating', () => {
  const api = readFileSync(fileURLToPath(new URL('../services/ApiService.ts', import.meta.url)), 'utf8');
  const serviceMethod = api.match(/async getMyDekWraps\(\)[\s\S]*?\n  },/);
  const initMethod = api.match(/async initDek\(\)[\s\S]*?\n  },/);
  assert.ok(serviceMethod);
  assert.ok(initMethod);
  assert.match(serviceMethod[0], /parseDekWrapResponse\(resp\)/);
  assert.match(initMethod[0], /latestVersion === null \? 1 : latestVersion \+ 1/);
  assert.doesNotMatch(initMethod[0], /latestVersion[^;]*\?\?\s*0/);
});
