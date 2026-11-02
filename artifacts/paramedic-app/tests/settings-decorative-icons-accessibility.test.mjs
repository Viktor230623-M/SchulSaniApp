import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const readSource = relativePath => readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
const settings = readSource('../app/settings.tsx');
const reports = readSource('../app/(tabs)/reports/index.tsx');
const reportDetail = readSource('../app/report/[id].tsx');
const news = readSource('../app/(tabs)/news/index.tsx');

function assertIconsHidden(source, iconName, expectedCount, screen) {
  const icons = [...source.matchAll(/<Ionicons\b[\s\S]*?\/>/g)]
    .map(([icon]) => icon)
    .filter(icon => icon.includes(`name="${iconName}"`));
  assert.equal(icons.length, expectedCount, `${screen} has the expected ${iconName} icon instances`);

  for (const icon of icons) {
    assert.match(icon, /\baccessibilityElementsHidden\b/, `${screen} ${iconName} hides descendants on iOS`);
    assert.match(icon, /\bimportantForAccessibility="no-hide-descendants"/, `${screen} ${iconName} hides descendants on Android`);
  }
}

test('reported decorative Ionicons use native descendant hiding on both platforms', () => {
  for (const iconName of ['key-outline', 'shield-checkmark', 'phone-portrait-outline', 'lock-closed-outline', 'eye-off-outline']) {
    assertIconsHidden(settings, iconName, 1, 'Settings');
  }
  const settingsChevron = [...settings.matchAll(/<Ionicons\b[\s\S]*?\/>/g)]
    .map(([icon]) => icon)
    .filter(icon => icon.includes('name={showCryptoDetails ? "chevron-up" : "chevron-down"}'));
  assert.equal(settingsChevron.length, 1, 'Settings has the expected crypto details chevron');
  assert.match(settingsChevron[0], /\baccessibilityElementsHidden\b/);
  assert.match(settingsChevron[0], /\bimportantForAccessibility="no-hide-descendants"/);

  assertIconsHidden(reports, 'document-text-outline', 3, 'Reports list');
  assertIconsHidden(reportDetail, 'shield-checkmark-outline', 1, 'Report detail');
  assertIconsHidden(news, 'newspaper-outline', 1, 'News');
});
