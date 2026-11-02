import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { THEMES } from '../constants/theme.ts';

const screenPath = fileURLToPath(new URL('../app/(tabs)/duty/absences.tsx', import.meta.url));
const source = readFileSync(screenPath, 'utf8');
const i18n = readFileSync(fileURLToPath(new URL('../constants/i18n.ts', import.meta.url)), 'utf8');

function luminance(hex) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

test('absence approve and reject labels meet AA contrast in both themes', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(contrast(theme.onAction, theme.tint) >= 4.5, `${name} approve label`);
    assert.ok(contrast('#111827', theme.danger) >= 4.5, `${name} reject label`);
    assert.ok(contrast(theme.dangerText, theme.card) >= 4.5, `${name} outlined reject label`);
  }

  assert.match(source, /color:\s*theme\.onAction[^}]*\}\]\}>\s*\{t\("loa\.approve"/s);
  assert.match(source, /color:\s*theme\.dangerText[^}]*\}\]\}>\s*\{t\("loa\.reject"/s);
  assert.match(source, /color:\s*"#111827"[^}]*\}\]\}>\s*\{t\("loa\.reject"/s);
});

test('rejection reason keeps a persistent visible and VoiceOver label', () => {
  const rejectForm = source.slice(source.indexOf('<Modal visible={!!rejectId'));
  assert.match(rejectForm, /<Text[^>]*>\{t\("loa\.rejectReason", lang\)\}<\/Text>/);
  assert.match(rejectForm, /accessibilityLabel=\{t\("loa\.rejectReason", lang\)\}/);
});

test('rejection form content and submit action remain scrollable above the iOS keyboard', () => {
  const rejectForm = source.slice(source.indexOf('<Modal visible={!!rejectId'));
  assert.match(rejectForm, /<KeyboardAvoidingView[^>]*behavior=\{Platform\.OS === "ios" \? "padding" : undefined\}/);
  assert.match(rejectForm, /<ScrollView[\s\S]*?<TextInput[\s\S]*?<Pressable[\s\S]*?<\/ScrollView>/);
});

test('absence moderation actions meet the 44 point touch target minimum', () => {
  const buttonStyle = source.match(/\n  btn: \{([^}]+)\}/)?.[1];
  assert.ok(buttonStyle, 'moderation button style exists');
  assert.match(buttonStyle, /minHeight:\s*44/);
});

test('absence moderation actions expose button semantics', () => {
  assert.match(source, /onPress=\{\(\) => \{ setRejectId\(item\.id\); \}\}\s+accessibilityRole="button"/);
  assert.match(source, /onPress=\{\(\) => handleApprove\(item\.id\)\}\s+accessibilityRole="button"/);
});

test('absence request loading starts pending and failures preserve cached requests', () => {
  assert.match(source, /const \[loading, setLoading\] = useState\(true\)/);
  const load = source.slice(source.indexOf('  async function load()'), source.indexOf('\n  async function onRefresh()'));
  assert.match(load, /setLOARequests\(data\)/);
  assert.match(load, /catch \(err\) \{[\s\S]*?setLoadError\(true\);/);
  assert.doesNotMatch(load, /setLOARequests\(\[\]\)/);
});

test('absence load error is accessible, retryable, and suppresses the no requests state', () => {
  assert.match(source, /const \[loadError, setLoadError\] = useState\(false\)/);
  assert.match(source, /<View accessibilityRole="alert"[^>]*>[\s\S]*?t\("loa\.loadError", lang\)[\s\S]*?t\("loa\.loadErrorDesc", lang\)[\s\S]*?accessibilityRole="button"[\s\S]*?accessibilityLabel=\{t\("common\.retry", lang\)\}/);
  assert.match(source, /!loading\s*&&\s*!loadError\s*\?/);
  assert.equal((i18n.match(/loadError: "(?:Could not load absence requests|Abwesenheitsanträge konnten nicht geladen werden)"/g) ?? []).length, 2);
  assert.equal((i18n.match(/loadErrorDesc: "(?:There may be a connection problem[^"]*Previously loaded requests remain visible|Möglicherweise liegt ein Verbindungsproblem[^"]*Bereits geladene Anträge bleiben sichtbar)[^"]*"/g) ?? []).length, 2);
});
