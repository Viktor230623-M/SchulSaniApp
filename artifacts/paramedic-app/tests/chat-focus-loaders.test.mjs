import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const primitives = read('../components/chat/ChatPrimitives.tsx');
const details = read('../app/(tabs)/chat/[groupId]/details.tsx');
const i18n = read('../constants/i18n.ts');
const focusedRoutes = [
  '../app/(tabs)/chat/index.tsx',
  '../app/(tabs)/chat/create.tsx',
  '../app/(tabs)/chat/[groupId].tsx',
  '../app/(tabs)/chat/[groupId]/details.tsx',
  '../app/(tabs)/chat/[groupId]/members.tsx',
  '../components/chat/useChatGroup.ts',
].map(read);

test('chat translation callback stays stable until the language changes', () => {
  assert.match(primitives, /import React,\s*\{[^}]*useCallback[^}]*\} from "react"/);
  assert.match(primitives, /const tr = useCallback\(\(key:\s*string\)\s*=>\s*t\(`chat\.\$\{key\}`,\s*lang\),\s*\[lang\]\);/);
});

test('chat focus loaders use Expo Router navigation context', () => {
  for (const source of focusedRoutes) {
    assert.match(source, /import \{[^}]*useFocusEffect[^}]*\} from "expo-router"/);
    assert.doesNotMatch(source, /import \{[^}]*useFocusEffect[^}]*\} from "@react-navigation\/native"/);
  }
});

test('group details exposes and retries ordinary history load failures', () => {
  assert.match(details, /const \[historyError, setHistoryError\] = useState\(false\);/);
  assert.match(details, /setHistoryError\(false\);/);
  assert.match(details, /else\s*\{\s*setHistoryLocked\(false\);\s*setHistoryError\(true\);\s*\}/);
  assert.match(details, /historyError\s*\?\s*<ChatError[\s\S]*?onRetry=\{\(\)\s*=>\s*setHistoryRetry\(\(attempt\)\s*=>\s*attempt \+ 1\)\}[\s\S]*?retryLabel=\{tr\("retryLoad"\)\}/);
  const historyErrors = [...i18n.matchAll(/historyLoadError:\s*"([^\"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(historyErrors, [
    "Ältere Nachrichten konnten nicht geprüft werden. Bitte versuche es erneut.",
    "Could not check older messages. Please try again.",
  ]);
});
