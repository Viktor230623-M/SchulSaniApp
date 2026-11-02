import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const screen = read('../app/entsperren.tsx');
const dictionary = read('../constants/i18n.ts');

test('unlock secret controls expose localized accessible labels and button state', () => {
  assert.match(screen, /accessibilityLabel=\{hasKeypair === false \? t\("crypto\.unlockCode", lang\) : t\("crypto\.secret", lang\)\}/);
  assert.match(screen, /accessibilityRole="button"[\s\S]*?accessibilityLabel=\{showSecret \? t\("crypto\.hideSecret", lang\) : t\("crypto\.showSecret", lang\)\}/);
  assert.match(screen, /accessibilityRole="button"[\s\S]*?accessibilityLabel=\{hasKeypair === false \? t\("crypto\.setupButton", lang\) : t\("crypto\.unlockButton", lang\)\}[\s\S]*?accessibilityState=\{\{ disabled: busy \|\| !secret\.trim\(\), busy \}\}/);
  assert.match(dictionary, /showSecret: "Passwort oder Entsperr-Code anzeigen"/);
  assert.match(dictionary, /hideSecret: "Passwort oder Entsperr-Code verbergen"/);
  assert.match(dictionary, /showSecret: "Show password or unlock code"/);
  assert.match(dictionary, /hideSecret: "Hide password or unlock code"/);
});

test('unlock errors are exposed as alerts and the form remains scrollable with the keyboard', () => {
  assert.match(screen, /<View accessibilityRole="alert" style=\{\[styles\.errorBox/);
  assert.match(screen, /<ScrollView[\s\S]*?keyboardShouldPersistTaps="handled"[\s\S]*?keyboardDismissMode="interactive"[\s\S]*?automaticallyAdjustKeyboardInsets/);
  assert.match(screen, /scroll:\s*\{\s*paddingHorizontal:\s*24,\s*alignItems:\s*"center"\s*\}/);
  assert.match(screen, /card:\s*\{[\s\S]*?width:\s*"100%"[\s\S]*?maxWidth:\s*400/);
  assert.match(screen, /secretToggle:\s*\{\s*minWidth:\s*44,\s*minHeight:\s*44/);
});
