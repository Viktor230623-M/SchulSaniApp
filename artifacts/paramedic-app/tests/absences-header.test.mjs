import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const layoutPath = fileURLToPath(new URL('../app/(tabs)/duty/_layout.tsx', import.meta.url));
const source = readFileSync(layoutPath, 'utf8');

test('absences native back button hides the previous screen title', () => {
  assert.match(source, /name="absences"\s+options=\{\{\s*\.\.\.absences,\s*headerBackTitle:\s*""\s*\}\}/s);
});
