import assert from 'node:assert/strict';
import test from 'node:test';
import { THEMES } from '../constants/theme.ts';

function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}

function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

test('interactive action colors remain legible in every theme', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(theme.action && theme.actionFill && theme.onAction, `${name} needs semantic action colors`);
    assert.ok(contrast(theme.action, theme.card) >= 3, `${name} action on card`);
    assert.ok(contrast(theme.action, theme.background) >= 3, `${name} action on background`);
    assert.ok(contrast(theme.onAction, theme.actionFill) >= 4.5, `${name} filled action text`);
    assert.ok(contrast(theme.text, theme.card) >= 3, `${name} neutral header icon`);
    assert.ok(contrast(theme.danger, theme.card) >= 3, `${name} emergency header icon`);
  }
});

test('old light brand green is insufficient for a header icon', () => {
  assert.ok(contrast('#22C55E', '#F7F7F9') < 3);
});

function blend(foreground, background, opacity) {
  return '#' + [1, 3, 5].map(i => Math.round(
    parseInt(foreground.slice(i, i + 2), 16) * opacity
    + parseInt(background.slice(i, i + 2), 16) * (1 - opacity)
  ).toString(16).padStart(2, '0')).join('');
}

test('filled controls retain readable text and boundaries while pressed', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(theme.actionFill, `${name} needs a separate filled surface`);
    for (const surface of [theme.card, theme.background, theme.backgroundTertiary]) {
      const fill = blend(theme.actionFill, surface, 0.85);
      const text = blend(theme.onAction, surface, 0.85);
      const border = blend(theme.action, surface, 0.85);
      assert.ok(contrast(text, fill) >= 4.5, `${name} pressed filled text`);
      assert.ok(contrast(border, surface) >= 3, `${name} pressed control boundary`);
    }
  }
});
