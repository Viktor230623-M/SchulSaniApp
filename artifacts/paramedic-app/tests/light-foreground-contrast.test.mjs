import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { THEMES } from '../constants/theme.ts';

const appRoot = fileURLToPath(new URL('../', import.meta.url));

function luminance(hex) {
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

test('light tertiary text is readable on app surfaces', () => {
  for (const surface of [THEMES.light.card, THEMES.light.background, THEMES.light.backgroundSecondary, THEMES.light.backgroundTertiary, THEMES.light.inputBackground]) {
    assert.ok(contrast(THEMES.light.textTertiary, surface) >= 4.5,
      `light textTertiary must reach 4.5:1 on ${surface}`);
  }
});

test('brand tint is not used as readable text or meaningful icon foreground', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const foregroundTint = /(?:color\s*:[^}\n]*theme\.tint\b|color=\{[^}]*theme\.tint\b)/;
  const files = [];
  function collect(directory) {
    for (const entry of readdirSync(directory)) {
      if (entry === 'node_modules' || entry === '.expo') continue;
      const path = `${directory}/${entry}`;
      if (statSync(path).isDirectory()) collect(path);
      else if (/\.(?:tsx|ts)$/.test(entry) && !entry.endsWith('.test.ts')) files.push(path);
    }
  }
  collect(appRoot);
  const matches = files.flatMap(path => {
    const source = readFileSync(path, 'utf8');
    return source.split('\n').flatMap((line, index) => {
      const textMarkup = line.slice(line.indexOf('<Text'));
      const textTint = textMarkup !== line && foregroundTint.test(textMarkup);
      const computedForeground = /\bconst\s+color\s*=.*theme\.tint\b/.test(line);
      const directForeground = foregroundTint.test(line) && !/(?:GlassLoader|ActivityIndicator|MedicalCross)/.test(line);
      return directForeground || textTint || computedForeground ? [`${path}:${index + 1}`] : [];
    });
  });
  assert.deepEqual(matches, [], `use theme.action for readable tint foregrounds:\n${matches.join('\n')}`);
});
