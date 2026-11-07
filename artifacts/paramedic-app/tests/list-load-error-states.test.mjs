import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const absenceScreen = readFileSync(fileURLToPath(new URL('../app/(tabs)/duty/absences.tsx', import.meta.url)), 'utf8');
const newsScreen = readFileSync(fileURLToPath(new URL('../app/(tabs)/news/index.tsx', import.meta.url)), 'utf8');

for (const [name, source] of [['absences', absenceScreen], ['news', newsScreen]]) {
  test(`${name} separates a failed initial load from a successful empty result`, () => {
    assert.match(source, /import \{ LoadErrorNotice \} from "@\/components\/LoadErrorNotice"/);
    assert.match(source, /setLoadError\(false\)/);
    assert.match(source, /setLoadError\(true\)/);
    assert.match(source, /loadError\s*\?\s*<LoadErrorNotice onRetry=\{load\}/);
    assert.match(source, /loadError\s*&&[\s\S]{0,100}<LoadErrorNotice onRetry=\{load\}/);
  });

  test(`${name} keeps the current list after a refresh failure`, () => {
    assert.match(source, /catch\s*\([^)]*\)\s*\{[\s\S]*?setLoadError\(true\);[\s\S]*?\} finally/);
    assert.doesNotMatch(source, /catch\s*\([^)]*\)\s*\{[^}]*set(?:LOARequests|News)\(\[\]\)/);
  });
}
