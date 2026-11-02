import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { LOA_STATUS_BADGE_ALPHA, LOA_STATUS_BADGE_PALETTE } from '../constants/loaStatusBadge.ts';
import { THEMES, withAlpha } from '../constants/theme.ts';

const screen = readFileSync(fileURLToPath(new URL('../app/(tabs)/duty/absences.tsx', import.meta.url)), 'utf8');

function composite(foreground, alpha, background) {
  const channels = [1, 3, 5].map((index) => {
    const front = Number.parseInt(foreground.slice(index, index + 2), 16);
    const back = Number.parseInt(background.slice(index, index + 2), 16);
    return Math.round(front * alpha + back * (1 - alpha)).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

function luminance(hex) {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

test('absence status badge labels meet AA contrast in light and dark themes', () => {
  for (const [status, palette] of Object.entries(LOA_STATUS_BADGE_PALETTE)) {
    for (const [themeName, theme] of Object.entries(THEMES)) {
      const rgba = withAlpha(palette.color, LOA_STATUS_BADGE_ALPHA);
      const badgeBackground = composite(palette.color, LOA_STATUS_BADGE_ALPHA, theme.card);
      assert.equal(rgba.startsWith('rgba('), true);
      assert.ok(
        contrast(palette.text[themeName], badgeBackground) >= 4.5,
        `${status} label in ${themeName} theme`,
      );
    }
  }

  assert.match(screen, /backgroundColor:\s*withAlpha\(cfg\.color,\s*LOA_STATUS_BADGE_ALPHA\)/);
  assert.match(screen, /color:\s*cfg\.text\[dunkel\s*\?\s*"dark"\s*:\s*"light"\]/);
  assert.match(screen, /const cfg = LOA_STATUS_BADGE_PALETTE\[status\]/);
  assert.match(screen, /<StatusBadge\s+status=\{item\.status\}\s+lang=\{lang\}\s+dunkel=\{dunkel\}\s*\/>/);
});
