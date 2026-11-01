import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const missions = read('../app/(tabs)/missions/index.tsx');
const chat = read('../app/(tabs)/chat.tsx');
const duty = read('../app/(tabs)/duty/index.tsx');

test('missions wait for the first request and expose refresh failures alongside cached missions', () => {
  assert.match(missions, /const \[initialLoadComplete, setInitialLoadComplete\] = useState\(false\)/);
  assert.match(missions, /setInitialLoadComplete\(true\)/);
  assert.match(missions, /!missionsLoading\s*&&\s*initialLoadComplete\s*\?/);
  assert.match(missions, /loadError\s*&&\s*visibleMissions\.length\s*>\s*0[\s\S]*?accessibilityRole="alert"[\s\S]*?accessibilityLabel=\{t\("common\.retry", lang\)\}/);
});

test('mission collection tabs meet the 44 point minimum touch target', () => {
  assert.match(missions, /collectionTab:\s*\{[^}]*minHeight:\s*44/);
});

test('chat list and message history keep errors separate from successful empty states', () => {
  assert.match(chat, /ListEmptyComponent=\{!loading\s*&&\s*!loadFailed\s*\?/);
  assert.match(chat, /ListEmptyComponent=\{!loading\s*&&\s*!loadFailed\s*\?\s*<Text[^>]*>\{activeGroup\.keyVersion/);
  assert.match(chat, /accessibilityRole="alert"[\s\S]*?loadFailed\s*\?\s*<Pressable accessibilityRole="button" onPress=\{retryLoad\}/);
  assert.match(chat, /function openGroup\(groupId: string\) \{[\s\S]*?setLoading\(true\);[\s\S]*?setActiveGroupId\(groupId\);/);
  assert.match(chat, /onPress=\{\(\) => openGroup\(item\.id\)\}/);
});

test('duty status and lists start pending and surface retryable load errors', () => {
  assert.match(duty, /const \[listLoading, setListLoading\] = useState\(true\)/);
  assert.match(duty, /const \[rosterLoading, setRosterLoading\] = useState\(true\)/);
  assert.match(duty, /const \[statusLoading, setStatusLoading\] = useState\(true\)/);
  assert.match(duty, /statusError\s*\?\s*\([\s\S]*?accessibilityRole="alert"[\s\S]*?accessibilityLabel=\{t\("common\.retry", lang\)\}/);
  assert.match(duty, /rosterError\s*&&\s*\([\s\S]*?rosterLoadFailed[\s\S]*?accessibilityLabel=\{t\("common\.retry", lang\)\}/);
  assert.match(duty, /listError\s*&&\s*\([\s\S]*?onDutyLoadFailed[\s\S]*?accessibilityLabel=\{t\("common\.retry", lang\)\}/);
  assert.match(duty, /!rosterLoading\s*&&\s*!rosterError\s*&&\s*dayKeys\.length\s*===\s*0/);
  assert.match(duty, /!listLoading\s*&&\s*!listError\s*&&\s*onDutyUsers\.length\s*===\s*0/);
  assert.match(duty, /loadErrorText:\s*\{[^}]*flexShrink:\s*1[^}]*minWidth:\s*0/);
});

test('duty day reset is a labeled button with an Apple sized touch target', () => {
  assert.match(duty, /accessibilityRole="button" accessibilityLabel=\{t\("duty\.rosterAllDays", lang\)\} style=\{styles\.filterReset\}/);
  assert.match(duty, /filterReset:\s*\{[^}]*minHeight:\s*44/);
});

test('week navigation immediately loads the new week and invalidates prior requests', () => {
  const loadRoster = duty.slice(duty.indexOf('  async function loadRoster()'), duty.indexOf('\n  useEffect(() => {\n    // Sync the backend status'));
  const moveWeek = duty.slice(duty.indexOf('  function moveWeek('), duty.indexOf('\n  async function doJoin('));

  assert.match(loadRoster, /const requestVersion = \+\+rosterRequestVersion\.current/);
  assert.match(loadRoster, /if \(requestVersion !== rosterRequestVersion\.current\) return;[\s\S]*?setShifts\(result\)/);
  assert.match(loadRoster, /catch \(err\) \{\s*if \(requestVersion !== rosterRequestVersion\.current\) return;[\s\S]*?setRosterError\(true\)/);
  assert.match(loadRoster, /finally \{\s*if \(requestVersion === rosterRequestVersion\.current\) setRosterLoading\(false\);/);
  assert.ok(moveWeek.indexOf('rosterRequestVersion.current += 1;') < moveWeek.indexOf('setRosterLoading(true);'));
  assert.ok(moveWeek.indexOf('setRosterLoading(true);') < moveWeek.indexOf('setRosterError(false);'));
  assert.match(moveWeek, /if \(delta !== 0\) \{\s*setShifts\(\[\]\);\s*setSelectedDay\(null\);/);
  assert.match(moveWeek, /setWeekStart\(/);
});

test('each duty load error has one alert semantic on its container', () => {
  assert.equal((duty.match(/accessibilityRole="alert"/g) ?? []).length, 3);
  assert.doesNotMatch(duty, /<Text accessibilityRole="alert"/);
});
