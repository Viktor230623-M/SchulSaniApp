import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const screenPath = fileURLToPath(new URL('../app/(tabs)/news/index.tsx', import.meta.url));
const source = readFileSync(screenPath, 'utf8');
const translations = readFileSync(fileURLToPath(new URL('../constants/i18n.ts', import.meta.url)), 'utf8');

function pressableContaining(actionCall) {
  const actionIndex = source.indexOf(actionCall);
  if (actionIndex < 0) return '';
  const start = source.lastIndexOf('<Pressable', actionIndex);
  const end = source.indexOf('</Pressable>', actionIndex);
  return start < 0 || end < 0 ? '' : source.slice(start, end);
}

test('meeting form fields have persistent VoiceOver names and announce invalid times', () => {
  assert.match(source, /testID="meeting-start-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingStartTime", lang\)\}/);
  assert.match(source, /testID="meeting-end-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingEndTime", lang\)\}/);
  assert.match(source, /accessibilityLabel=\{t\("news\.meetingLocation", lang\)\}/);
  assert.match(source, /testID="meeting-time-error"[^>]*accessibilityRole="alert"/);
});

test('meeting form keeps its footer above the iOS keyboard', () => {
  assert.match(source, /<KeyboardAvoidingView[^>]*behavior=\{Platform\.OS === "ios" \? "padding" : undefined\}/);
  assert.match(source, /<KeyboardAvoidingView[\s\S]*?<ScrollView[\s\S]*?formFooter[\s\S]*?<\/KeyboardAvoidingView>/);
});

test('meeting date and time controls have distinct VoiceOver names', () => {
  assert.match(source, /<DatePickerField[\s\S]*?label=\{t\("news\.meetingStart", lang\)\}/);
  assert.match(source, /testID="meeting-start-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingStartTime", lang\)\}/);
  assert.match(source, /testID="meeting-end-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingEndTime", lang\)\}/);
  assert.match(translations, /meetingStartTime:\s*"Startzeit"/);
  assert.match(translations, /meetingStartTime:\s*"Start time"/);
  assert.match(translations, /meetingEndTime:\s*"Endzeit"/);
  assert.match(translations, /meetingEndTime:\s*"End time"/);
});

test('tapping a News card expands it without grouping its actions', () => {
  assert.match(source, /<Pressable\s+accessible=\{false\}\s+onPress=\{toggleExpanded\}[\s\S]*?<View style=\{styles\.cardHeader\}>/);
  assert.match(source, /accessibilityRole="button"[\s\S]*?accessibilityState=\{\{ expanded \}\}/);
  assert.ok((source.match(/handleCardAction\(event,/g) ?? []).length >= 9, 'the card toggle and all nested actions are isolated');
});

test('edit meeting inputs have persistent names and announce time errors', () => {
  assert.match(source, /testID="edit-meeting-start-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingStartTime", lang\)\}/);
  assert.match(source, /testID="edit-meeting-end-time"[\s\S]*?accessibilityLabel=\{t\("news\.meetingEndTime", lang\)\}/);
  assert.match(source, /testID="edit-meeting-location"[\s\S]*?accessibilityLabel=\{t\("news\.meetingLocation", lang\)\}/);
  assert.match(source, /testID="edit-meeting-time-error"[^>]*accessibilityRole="alert"/);
});

test('edit article fields keep visible localized labels after text is entered', () => {
  const editForm = source.slice(source.indexOf('{/* Edit Modal */'));
  for (const key of ['newsTitle', 'summary', 'content']) {
    const label = `<Text style={[styles.formLabel, { color: theme.text }]}>{t("news.${key}", lang)}</Text>`;
    const labelIndex = editForm.indexOf(label);
    assert.notEqual(labelIndex, -1, `${key} has a visible localized label`);
    const field = editForm.slice(labelIndex, labelIndex + 500);
    assert.ok(field.includes(`accessibilityLabel={t("news.${key}", lang)}`), `${key} input has a persistent accessible name`);
    if (key !== 'content') assert.match(field, /styles\.textInLabeled/, `${key} input uses the labeled field spacing`);
  }
});

test('edit submit remains fixed above the iOS keyboard', () => {
  assert.match(source, /<KeyboardAvoidingView[^>]*testID="edit-meeting-form"[^>]*behavior=\{Platform\.OS === "ios" \? "padding" : undefined\}/);
  assert.match(source, /<KeyboardAvoidingView[^>]*testID="edit-meeting-form"[\s\S]*?<ScrollView[\s\S]*?testID="edit-form-footer"[\s\S]*?testID="edit-submit"[\s\S]*?<\/KeyboardAvoidingView>/);
  assert.match(source, /<\/ScrollView>\s*<View testID="edit-form-footer"/);
});

test('News card owner and moderation actions have explicit localized button names', () => {
  const notifyButton = pressableContaining('onToggleNotify(item.id');
  const rejectButton = pressableContaining('onReject(item.id)');
  const approveButton = pressableContaining('onApprove(item.id)');
  const editButton = pressableContaining('onEdit(item)');
  assert.match(notifyButton, /accessibilityRole="button"/);
  assert.match(notifyButton, /accessibilityLabel=\{t\("news\.meetingNotify", lang\)\}/);
  assert.match(notifyButton, /accessibilityHint=\{t\(item\.meetingNotifyOnSignup \? "news\.meetingNotifyOff" : "news\.meetingNotifyOn", lang\)\}/);
  assert.match(rejectButton, /accessibilityRole="button"/);
  assert.match(rejectButton, /accessibilityLabel=\{t\("news\.reject", lang\)\}/);
  assert.match(approveButton, /accessibilityRole="button"/);
  assert.match(approveButton, /accessibilityLabel=\{t\("news\.approve", lang\)\}/);
  assert.match(editButton, /accessibilityRole="button"/);
  assert.match(editButton, /accessibilityLabel=\{t\("common\.edit", lang\)\}/);
});
