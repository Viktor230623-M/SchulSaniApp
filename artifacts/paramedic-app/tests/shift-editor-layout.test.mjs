import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const screenPath = fileURLToPath(new URL('../app/(tabs)/duty/index.tsx', import.meta.url));
const source = readFileSync(screenPath, 'utf8');
const modalStart = source.indexOf('<Modal visible transparent animationType="fade"');
const modalEnd = source.indexOf('</Modal>', modalStart);
const modal = source.slice(modalStart, modalEnd);

test('shift editor reserves a visible scroll viewport on iPad window heights', () => {
  assert.match(modal, /<View style=\{\[styles\.modalCard,\s*\{ height: "90%", maxHeight: Math\.min\(windowHeight - 40, 760\)/);
  assert.match(modal, /<ScrollView[^>]*testID="shift-form-scroll-view"/);
  assert.match(modal, /style=\{\{ flex: 1, flexBasis: 0, minHeight: 0, maxHeight: scrollMaxHeight \}\}/);
});

test('shift editor form stays scrollable when the iOS keyboard opens', () => {
  assert.match(modal, /<KeyboardAvoidingView[\s\S]*?behavior=\{Platform\.OS === "ios" \? "height" : undefined\}/);
  assert.match(modal, /<KeyboardAvoidingView[\s\S]*?<ScrollView[\s\S]*?<\/KeyboardAvoidingView>/);
  assert.match(modal, /keyboardShouldPersistTaps="handled"/);
});
