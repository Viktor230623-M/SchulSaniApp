import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const screen = readFileSync(fileURLToPath(new URL('../app/report/[id].tsx', import.meta.url)), 'utf8');

test('local draft restore errors do not become report load errors or enable draft overwrite', () => {
  const loadReport = screen.slice(screen.indexOf('  async function loadReport()'), screen.indexOf('\n  function retryLoadReport()'));

  assert.match(loadReport, /const r = await ApiService\.getIncidentReport\(id\);[\s\S]*?setReport\(r\);/);
  assert.match(loadReport, /try \{\s*await restoreLocalDraft\(id\);\s*hydrated\.current = true;\s*\} catch \{[\s\S]*?setLocalDraftStatus\("error"\);/);
  assert.match(loadReport, /Keep autosave paused so this fallback content cannot overwrite that draft\./);
  assert.doesNotMatch(loadReport, /catch \{[\s\S]*?setLoadError\(true\);[\s\S]*?restoreLocalDraft/);
});
