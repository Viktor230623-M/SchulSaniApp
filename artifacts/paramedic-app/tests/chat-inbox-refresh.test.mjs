import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../app/(tabs)/chat/index.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

function mountInbox() {
  const requests = [];
  const state = [];
  let cursor = 0;
  let focus;
  const modules = {
    react: {
      useCallback: (callback) => callback,
      useMemo: (compute) => compute(),
      useRef(current) {
        const index = cursor++;
        if (!(index in state)) state[index] = { current };
        return state[index];
      },
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (value) => { state[index] = value; }];
      },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': {
      View: 'View', Text: 'Text', FlatList: 'FlatList', RefreshControl: 'RefreshControl',
      Pressable: 'Pressable', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
      StyleSheet: { create: (styles) => styles, hairlineWidth: 1 },
      Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 390 }),
    },
    'expo-router': { Stack: { Screen: 'Screen' }, useFocusEffect: (effect) => { focus = effect; } },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@/components/HeaderIconButton': { HeaderIconButton: 'HeaderIconButton' },
    '@/components/ManagementHeaderButton': { ManagementHeaderButton: 'ManagementHeaderButton' },
    '@/components/chat/ChatPrimitives': {
      ChatIcon: 'ChatIcon', ChatPageHeader: 'ChatPageHeader', ChatPrimaryAction: 'ChatPrimaryAction', ChatSurface: 'ChatSurface',
      useChatEnvironment: () => ({ theme: {}, tr: (key) => key, lang: 'en' }),
    },
    '@/components/nativeTabHeader': { useNativeTabHeaderOptions: () => ({}) },
    '@/hooks/useScreenInsets': { useTabListPadding: () => ({}) },
    '@/services/ApiService': { default: {
      getChatGroups: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    } },
  };
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => {
    assert.ok(id in modules, `Unexpected import: ${id}`);
    return modules[id];
  });
  return {
    requests,
    focus: () => focus(),
    renderList: () => {
      cursor = 0;
      return exports.default().props.children.find((node) => node.type === 'FlatList').props;
    },
  };
}

const chat = (id) => ({ id, title: id, createdAt: '2026-01-01' });

test('repeated focus during a pending inbox load schedules one trailing request', async () => {
  const inbox = mountInbox();
  inbox.renderList();
  inbox.focus();
  inbox.requests[0].resolve([chat('cached')]);
  await nextTurn();
  assert.deepEqual(inbox.renderList().data, [chat('cached')]);

  inbox.focus();
  inbox.focus();
  inbox.focus();
  assert.equal(inbox.requests.length, 2);

  inbox.requests[1].resolve([chat('stale')]);
  await nextTurn();
  assert.equal(inbox.requests.length, 3);
  assert.deepEqual(inbox.renderList().data, [chat('cached')]);

  inbox.requests[2].resolve([chat('latest')]);
  await nextTurn();
  assert.equal(inbox.requests.length, 3);
  assert.deepEqual(inbox.renderList().data, [chat('latest')]);
});

test('pull during an active inbox load stays refreshing until the trailing request finishes', async () => {
  const inbox = mountInbox();
  inbox.renderList();
  inbox.focus();
  inbox.renderList().refreshControl.props.onRefresh();
  inbox.renderList().refreshControl.props.onRefresh();
  assert.equal(inbox.requests.length, 1);
  assert.equal(inbox.renderList().refreshControl.props.refreshing, true);
  inbox.requests[0].resolve([chat('stale')]);
  await nextTurn();
  assert.equal(inbox.requests.length, 2);
  assert.equal(inbox.renderList().refreshControl.props.refreshing, true);
  inbox.requests[1].resolve([chat('latest')]);
  await nextTurn();
  assert.equal(inbox.requests.length, 2);
  assert.deepEqual(inbox.renderList().data, [chat('latest')]);
  assert.equal(inbox.renderList().refreshControl.props.refreshing, false);
});

test('duplicate taps on Retry share the current request', async () => {
  const inbox = mountInbox();
  inbox.renderList();
  inbox.focus();
  inbox.requests[0].reject(new Error('Offline'));
  await nextTurn();
  const error = inbox.renderList().ListHeaderComponent.props.children.find((node) => node?.type === 'ChatSurface');
  const retry = error.props.children.find((node) => node.props.label === 'retryLoad');
  retry.props.onPress();
  retry.props.onPress();
  inbox.requests[1].resolve([chat('recovered')]);
  await nextTurn();
  assert.equal(inbox.requests.length, 2);
  assert.deepEqual(inbox.renderList().data, [chat('recovered')]);
});
