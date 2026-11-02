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

test('unlock content centers when it fits and remains scrollable when it overflows', () => {
  assert.match(screen, /<View accessibilityRole="alert" style=\{\[styles\.errorBox/);
  assert.match(screen, /<ScrollView[\s\S]*?keyboardShouldPersistTaps="handled"[\s\S]*?keyboardDismissMode="interactive"[\s\S]*?automaticallyAdjustKeyboardInsets/);
  assert.match(screen, /scroll:\s*\{\s*flexGrow:\s*1,\s*justifyContent:\s*"center",\s*paddingHorizontal:\s*24,\s*alignItems:\s*"center"\s*\}/);
  assert.match(screen, /contentContainerStyle=\{\[styles\.scroll,\s*\{\s*paddingTop:\s*topPad\s*\+\s*40,\s*paddingBottom:\s*insets\.bottom\s*\+\s*40\s*\}\]\}/);
  assert.match(screen, /card:\s*\{[\s\S]*?width:\s*"100%"[\s\S]*?maxWidth:\s*400/);
  assert.match(screen, /secretToggle:\s*\{\s*minWidth:\s*44,\s*minHeight:\s*44/);
});

test('successful unlock clears text focus before navigating away', () => {
  assert.match(screen, /const secretInputRef = useRef<TextInput \| null>\(null\)/);
  assert.match(screen, /import \{[\s\S]*?Keyboard,[\s\S]*?\} from "react-native"/);
  assert.match(screen, /await ensureCryptoUnlocked\(secret\);[\s\S]*?secretInputRef\.current\?\.blur\(\);[\s\S]*?Keyboard\.dismiss\(\);[\s\S]*?router\.replace\(HOME_ROUTE\)/);
  assert.match(screen, /<TextInput\s+ref=\{secretInputRef\}/);
});
