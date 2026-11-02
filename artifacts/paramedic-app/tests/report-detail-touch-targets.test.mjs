import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const reportPath = fileURLToPath(new URL('../app/report/[id].tsx', import.meta.url));
const report = readFileSync(reportPath, 'utf8');

test('report correction section chips meet the 44 point touch target minimum', () => {
  const correctionStart = report.indexOf('{addendumKind === "correction" && (');
  assert.notEqual(correctionStart, -1, 'report correction section is rendered');
  const correctionEnd = report.indexOf('\n            )}', correctionStart);
  assert.notEqual(correctionEnd, -1, 'report correction section is closed');
  const correctionSection = report.slice(correctionStart, correctionEnd);
  const correctionChip = correctionSection.match(/<Pressable key=\{k\} onPress=\{\(\) => setAddendumSection\(k\)\}[^>]*>/)?.[0];
  assert.ok(correctionChip, 'correction section has an interactive chip');
  assert.match(correctionChip, /style=\{\[styles\.smallChip,/);

  const chipStyle = report.match(/smallChip:\s*\{([^}]+)\}/)?.[1];
  assert.ok(chipStyle, 'report correction chips have a shared style');

  const minimumHeight = Number(chipStyle.match(/minHeight:\s*(\d+)/)?.[1]);
  assert.ok(Number.isFinite(minimumHeight), 'report correction chips specify a minimum height');
  assert.ok(minimumHeight >= 44, `expected at least 44 points, got ${minimumHeight}`);
});
