import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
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

function blend(foreground, background, opacity) {
  return '#' + [1, 3, 5].map(index => Math.round(
    parseInt(foreground.slice(index, index + 2), 16) * opacity
    + parseInt(background.slice(index, index + 2), 16) * (1 - opacity)
  ).toString(16).padStart(2, '0')).join('');
}

test('solid primary and selected controls use the accessible action fill pair', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(contrast(theme.onAction, theme.actionFill) >= 4.5, `${name} action foreground on fill`);
    for (const surface of [theme.card, theme.background]) {
      assert.ok(contrast(blend(theme.onAction, surface, 0.9), blend(theme.actionFill, surface, 0.9)) >= 4.5,
        `${name} pressed action foreground on fill over ${surface}`);
    }
  }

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
  const tintFills = files.flatMap(path => readFileSync(path, 'utf8').split('\n').flatMap((line, index) => {
    const backgroundValue = /backgroundColor\s*:\s*([^,}\]]+)/.exec(line)?.[1] ?? '';
    const solidTintBackground = /theme\.tint\b/.test(backgroundValue)
      && !/theme\.tint[^,]*\+|withAlpha\(/.test(backgroundValue);
    return solidTintBackground ? [`${path}:${index + 1}`] : [];
  }));
  assert.deepEqual(tintFills, [], `use theme.actionFill for solid action surfaces:\n${tintFills.join('\n')}`);
});

test('pressed feedback keeps action labels legible and disabled chips look unavailable', async () => {
  const auth = readFileSync(new URL('../components/AuthSurface.tsx', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../app/settings.tsx', import.meta.url), 'utf8');
  const chips = readFileSync(new URL('../components/ChipTextField.tsx', import.meta.url), 'utf8');
  assert.match(auth, /style=\{\(\{\s*pressed\s*\}\)\s*=>[\s\S]{0,280}opacity:\s*0\.9/);
  assert.match(settings, /styles\.approveBtn,[\s\S]{0,140}opacity:\s*pressed\s*\?\s*0\.9/);
  assert.match(chips, /backgroundColor:\s*editable\s*\?[^\n]*:\s*theme\.backgroundTertiary/);
});

test('disabled action labels meet AA contrast on their disabled surfaces', async () => {
  const theme = THEMES.light;
  assert.ok(contrast(theme.text, theme.backgroundTertiary) >= 4.5);
  assert.ok(contrast(theme.textTertiary, theme.backgroundTertiary) >= 4.5);
  assert.ok(contrast(theme.textSecondary, theme.backgroundTertiary) < 4.5,
    'textSecondary must not be used for disabled labels on backgroundTertiary');
  assert.ok(contrast(theme.textSecondary, theme.inputBackground) >= 4.5,
    'textSecondary remains readable on the disabled news input surface');
  const absences = readFileSync(new URL('../app/(tabs)/duty/absences.tsx', import.meta.url), 'utf8');
  const duty = readFileSync(new URL('../app/(tabs)/duty/index.tsx', import.meta.url), 'utf8');
  const chat = readFileSync(new URL('../app/(tabs)/chat.tsx', import.meta.url), 'utf8');
  const crypto = readFileSync(new URL('../app/admin/crypto.tsx', import.meta.url), 'utf8');
  const candidates = readFileSync(new URL('../app/(tabs)/chat.tsx', import.meta.url), 'utf8');
  const reportSettings = readFileSync(new URL('../app/admin/report-settings.tsx', import.meta.url), 'utf8');
  const deleteAccount = readFileSync(new URL('../app/konto-loeschen.tsx', import.meta.url), 'utf8');
  assert.match(absences, /reasonMissing\s*\?\s*theme\.text\b/);
  assert.match(duty, /saveDisabled\s*\?\s*theme\.text\b/);
  assert.match(chat, /!draft\.trim\(\)[^}]*\?\s*theme\.textTertiary\b/);
  assert.match(crypto, /backgroundColor:\s*latestVersion === null\s*\?\s*theme\.backgroundTertiary\s*:\s*theme\.actionFill/);
  assert.match(crypto, /latestVersion === null\s*\?\s*theme\.text\s*:\s*theme\.onAction/);
  assert.match(crypto, /backgroundColor:\s*latestVersion === null\s*\?\s*theme\.backgroundTertiary/);
  assert.doesNotMatch(crypto, /opacity:\s*latestVersion === null\s*\?\s*0\.5/);
  assert.doesNotMatch(candidates, /opacity:\s*disabled\s*\?\s*0\.55/);
  assert.doesNotMatch(reportSettings, /opacity:\s*canSettings\s*\?\s*1\s*:\s*0\.6/);
  assert.match(deleteAccount, /backgroundColor:\s*!password\s*\|\|\s*loading\s*\?\s*theme\.backgroundTertiary/);
  assert.match(candidates, /backgroundColor:\s*disabled\s*\?\s*theme\.backgroundTertiary/);
  assert.match(candidates, /color:\s*disabled\s*\?\s*theme\.textTertiary/);
  assert.match(reportSettings, /backgroundColor:\s*canSettings\s*\?\s*theme\.card\s*:\s*theme\.backgroundTertiary/);
  assert.match(reportSettings, /color:\s*canSettings\s*\?\s*theme\.text\s*:\s*theme\.textTertiary/);
  assert.match(chat, /color:\s*busy\s*\|\|\s*\(createOpen\s*&&\s*!groupTitle\.trim\(\)\)\s*\?\s*theme\.text\s*:\s*theme\.onAction/);
  const chipDisabledText = readFileSync(new URL('../components/ChipTextField.tsx', import.meta.url), 'utf8');
  assert.ok(contrast(theme.textTertiary, theme.backgroundTertiary) >= 4.5);
  assert.match(chipDisabledText, /editable\s*&&\s*active\s*\?\s*theme\.onAction\s*:\s*editable\s*\?\s*theme\.text\s*:\s*theme\.textTertiary/);
});

test('textTertiary meets AA contrast on every light and dark theme surface', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    const surfaces = [theme.background, theme.backgroundSecondary, theme.backgroundTertiary, theme.card, theme.tabBar, theme.inputBackground];
    for (const surface of surfaces) {
      assert.ok(contrast(theme.textTertiary, surface) >= 4.5,
        `${name} textTertiary must reach 4.5:1 on ${surface}`);
    }
  }
  assert.ok(contrast(THEMES.dark.onAction, THEMES.dark.backgroundTertiary) < 4.5,
    'dark onAction is not a disabled foreground on backgroundTertiary');
  assert.ok(contrast(THEMES.dark.textTertiary, THEMES.dark.backgroundTertiary) >= 4.5);
});

test('disabled and loading controls use textTertiary on tertiary surfaces', async () => {
  const auth = readFileSync(new URL('../components/AuthSurface.tsx', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../app/login.tsx', import.meta.url), 'utf8');
  const unlock = readFileSync(new URL('../app/entsperren.tsx', import.meta.url), 'utf8');
  const confirm = readFileSync(new URL('../app/name-bestaetigen.tsx', import.meta.url), 'utf8');
  const password = readFileSync(new URL('../app/passwort-wechseln.tsx', import.meta.url), 'utf8');
  const privacy = readFileSync(new URL('../app/privacy-request.tsx', import.meta.url), 'utf8');
  const chat = readFileSync(new URL('../app/(tabs)/chat.tsx', import.meta.url), 'utf8');
  assert.match(auth, /color:\s*disabled\s*\?\s*theme\.textTertiary\s*:\s*theme\.onAction/);
  assert.match(auth, /ActivityIndicator color=\{theme\.textTertiary\}/);
  assert.match(login, /ActivityIndicator color=\{theme\.textTertiary\}/);
  assert.match(login, /isLocal\s*&&\s*\(!username\s*\|\|\s*!password\)\s*\?\s*theme\.textTertiary\s*:\s*theme\.onAction/);
  assert.match(unlock, /secret\.trim\(\)\s*\?\s*theme\.onAction\s*:\s*theme\.textTertiary/);
  assert.match(unlock, /ActivityIndicator color=\{theme\.textTertiary\}/);
  assert.match(confirm, /canConfirm\s*\?\s*theme\.onAction\s*:\s*theme\.textTertiary/);
  assert.match(password, /currentPassword\s*&&\s*newPassword\s*&&\s*repeatPassword\s*\?\s*theme\.onAction\s*:\s*theme\.textTertiary/);
  assert.match(privacy, /ActivityIndicator color=\{theme\.textTertiary\}/);
  assert.match(chat, /!draft\.trim\(\)\s*\|\|\s*busy\s*\|\|\s*activeGroup\.keyVersion\s*<\s*1\s*\?\s*theme\.textTertiary/);
});
