import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const appRoot = new URL('../', import.meta.url);

// No renderer is installed. Execute real component effects with controlled
// native boundaries; this harness models render, dependency changes and unmount.
function lifecycle() {
  const slots = [];
  let index = 0;
  let pending = [];
  let result;
  let render;
  const hooks = {
    useState(initial) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = initial;
      return [slots[slot], value => { slots[slot] = value; }];
    },
    useEffect(effect, deps) {
      const slot = index++;
      const previous = slots[slot];
      if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
        pending.push(() => {
          previous?.cleanup?.();
          slots[slot] = { deps, cleanup: effect() };
        });
      }
    },
    useSharedValue(initial) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = { value: initial };
      return slots[slot];
    },
  };
  return {
    hooks,
    mount(component) { render = component; return this.update(); },
    update() {
      index = 0;
      result = render();
      const effects = pending;
      pending = [];
      effects.forEach(effect => effect());
      return result;
    },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}

function load(relativePath, modules, globals = {}) {
  const source = readFileSync(new URL(relativePath, appRoot), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name in modules) return modules[name];
      throw new Error(`Unexpected dependency ${name}`);
    },
    ...globals,
  });
  return exports;
}

const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const native = { StyleSheet: { create: value => value, absoluteFill: {} }, View: 'View', Pressable: 'Pressable', useWindowDimensions: () => ({ width: 400 }), Platform: { OS: 'web' } };
function animation(harness) {
  const writes = [];
  const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' };
  // Reanimated 4.1 caches startup reduced=true. Omitted root policies read
  // that cache; repeat and sequence propagate their policy to unset children.
  const resolvePolicy = (policy, parent = true) => policy === ReduceMotion.Never
    ? false : policy === ReduceMotion.Always || policy === ReduceMotion.System ? true : parent;
  function start(animation, parent) {
    const reduced = resolvePolicy(animation.reduceMotion, parent);
    const children = animation.steps ?? (animation.sequence ? [animation.sequence] : []);
    children.forEach(child => start(child, reduced));
    animation.running = !reduced && children.every(child => child.running);
    return animation;
  }
  return {
    writes, ReduceMotion,
    default: { View: 'AnimatedView', Text: 'AnimatedText' },
    ...harness.hooks,
    useAnimatedStyle: callback => callback,
    withTiming: (target, config) => {
      const result = start({ target, kind: 'timing', reduceMotion: config?.reduceMotion });
      writes.push({ target, config, result });
      return result;
    },
    withSequence: (...steps) => ({ steps }),
    withRepeat: (sequence, repetitions, reverse, callback, reduceMotion) => start({ sequence, reduceMotion }),
    cancelAnimation: shared => { if (shared.value?.running) shared.value.running = false; },
  };
}

function react(harness) { return { ...harness.hooks, default: { ...harness.hooks, createElement: element } }; }

function findElement(root, predicate) {
  if (!root) return undefined;
  if (Array.isArray(root)) {
    for (const child of root) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return undefined;
  }
  if (typeof root !== 'object') return undefined;
  if (predicate(root)) return root;
  return findElement(root.props?.children, predicate);
}

test('web tab selection survives rapid changes and live reduced motion updates', () => {
  let reduced = true;
  let active = true;
  const harness = lifecycle();
  const animated = animation(harness);
  const { GlasTabLeiste } = load('components/GlasTabLeiste.tsx', {
    react: react(harness), 'react-native': native, 'react-native-reanimated': animated,
    'expo-blur': { BlurView: 'BlurView' }, 'expo-linear-gradient': { LinearGradient: 'Gradient' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '@/constants/theme': { istDunklesThema: () => false, withAlpha: value => value },
    '@/constants/motion': load('constants/motion.ts', {}), '@/hooks/useReduceMotion': { useReduceMotion: () => reduced },
  });
  const props = {
    state: { index: 0, routes: [{ key: 'duty', name: 'duty' }] },
    descriptors: { duty: { options: { title: 'Duty' } } },
    navigation: { emit: () => ({}), navigate() {} }, theme: {},
  };
  const tree = GlasTabLeiste(props);
  const field = tree.props.children[0].props.children[0][0];
  const selected = harness.mount(() => field.type({ ...field.props, aktiv: active }));
  const pill = selected.props.children[0];
  const opacity = () => pill.props.style.at(-1)().opacity;
  assert.equal(opacity(), 1);
  assert.equal(animated.writes.length, 0);
  active = false;
  harness.update();
  assert.equal(opacity(), 0);
  active = true;
  harness.update();
  assert.equal(opacity(), 1);
  reduced = false;
  harness.update();
  assert.equal(opacity().target, 1);
  assert.equal(opacity().running, true);
  assert.equal(animated.writes.at(-1).config.duration, 140);
  active = false;
  harness.update();
  assert.equal(opacity().target, 0);
  assert.equal(opacity().running, true);
  reduced = true;
  harness.update();
  assert.equal(opacity(), 0);
});

test('MedicalCross stops and resets when animate becomes false', () => {
  const harness = lifecycle();
  const animated = animation(harness);
  const { MedicalCross } = load('components/MedicalCross.tsx', {
    react: react(harness), 'react-native': native, 'react-native-reanimated': animated,
    '@/hooks/useReduceMotion': { useReduceMotion: () => false },
  });
  let active = true;
  const cross = harness.mount(() => MedicalCross({ animate: active }));
  const style = cross.props.style[0];
  active = false;
  harness.update();
  assert.equal(style().transform[0].scale, 1);
});

function preference(platform, accessibility = {}, browser) {
  const harness = lifecycle();
  const { useReduceMotion } = load('hooks/useReduceMotion.ts', {
    react: react(harness),
    'react-native': { Platform: { OS: platform }, AccessibilityInfo: accessibility },
  }, browser === undefined ? {} : { window: browser });
  return { harness, first: harness.mount(useReduceMotion) };
}

test('native preference starts reduced and a later event wins over the initial snapshot', async () => {
  let resolve;
  let listener;
  let removed = false;
  const { harness, first } = preference('ios', {
    isReduceMotionEnabled: () => new Promise(done => { resolve = done; }),
    addEventListener: (event, callback) => {
      assert.equal(event, 'reduceMotionChanged');
      listener = callback;
      return { remove() { removed = true; } };
    },
  });
  assert.equal(first, true);
  listener(true);
  resolve(false);
  await Promise.resolve();
  assert.equal(harness.update(), true);
  listener(false);
  assert.equal(harness.update(), false);
  harness.unmount();
  assert.equal(removed, true);
  listener(true);
  assert.equal(harness.update(), false);
});

test('native initial results after cleanup do not change preference', async () => {
  let resolve;
  const { harness } = preference('android', {
    isReduceMotionEnabled: () => new Promise(done => { resolve = done; }),
    addEventListener: () => ({ remove() {} }),
  });
  harness.unmount();
  resolve(false);
  await Promise.resolve();
  assert.equal(harness.update(), true);
});

test('native initial snapshot is applied when no newer event exists', async () => {
  const { harness } = preference('ios', {
    isReduceMotionEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove() {} }),
  });
  await Promise.resolve();
  assert.equal(harness.update(), false);
});

test('unavailable or rejected preference APIs keep the safe reduced default', async () => {
  assert.equal(preference('web').harness.update(), true);
  assert.equal(preference('web', {}, {}).harness.update(), true);
  assert.equal(preference('ios').harness.update(), true);
  const { harness } = preference('android', {
    isReduceMotionEnabled: () => Promise.reject(new Error('unsupported')),
    addEventListener: () => ({ remove() {} }),
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(harness.update(), true);
});

test('web preference responds live and removes its exact listener on cleanup', () => {
  let listener;
  let removed;
  const media = {
    matches: false,
    addEventListener: (event, callback) => { assert.equal(event, 'change'); listener = callback; },
    removeEventListener: (event, callback) => { assert.equal(event, 'change'); removed = callback; },
  };
  const { harness, first } = preference('web', {}, {
    matchMedia: query => { assert.equal(query, '(prefers-reduced-motion: reduce)'); return media; },
  });
  assert.equal(first, true);
  assert.equal(harness.update(), false);
  listener({ matches: true });
  assert.equal(harness.update(), true);
  harness.unmount();
  assert.equal(removed, listener);
  listener({ matches: false });
  assert.equal(harness.update(), true);
});


test('MedicalCross follows live preference despite a reduced startup cache', () => {
  const harness = lifecycle();
  const animated = animation(harness);
  let reduced = true;
  const { MedicalCross } = load('components/MedicalCross.tsx', {
    react: react(harness), 'react-native': native, 'react-native-reanimated': animated,
    '@/hooks/useReduceMotion': { useReduceMotion: () => reduced },
  });
  const cross = harness.mount(() => MedicalCross({ animate: true }));
  const scale = () => cross.props.style[0]().transform[0].scale;
  assert.equal(scale(), 1);
  reduced = false;
  harness.update();
  const firstPulse = scale();
  assert.equal(firstPulse.running, true);
  assert.equal(firstPulse.sequence.running, true);
  assert.ok(firstPulse.sequence.steps.every(step => step.running));
  reduced = true;
  harness.update();
  assert.equal(firstPulse.running, false);
  assert.equal(scale(), 1);
  reduced = false;
  harness.update();
  const nextPulse = scale();
  assert.equal(nextPulse.running, true);
  harness.unmount();
  assert.equal(nextPulse.running, false);
});

test('absence segment follows the latest tab and live motion preference', async () => {
  const harness = lifecycle();
  const animated = animation(harness);
  let reduced = true;
  const state = {
    language: 'en', theme: 'light', user: { id: 'self' }, loaRequests: [],
    setLOARequests() {}, addLOA() {}, updateLOA() {},
  };
  const themeModule = load('constants/theme.ts', {});
  const { default: Absences } = load('app/(tabs)/duty/absences.tsx', {
    react: react(harness), 'react-native': { ...native, FlatList: 'FlatList' },
    'react-native-reanimated': animated, '@expo/vector-icons': { Ionicons: 'Icon' },
    'expo-haptics': { selectionAsync: () => Promise.resolve() },
    'expo-router': { router: {}, Stack: { Screen: 'Screen' } },
    '@/constants/motion': load('constants/motion.ts', {}),
    '@/hooks/useReduceMotion': { useReduceMotion: () => reduced },
    '@/hooks/useScreenInsets': { useTabListPadding: () => ({}) },
    '@/components/TabScreenHeader': { TabScreenHeader: 'Header' },
    '@/components/HeaderIconButton': { HeaderIconButton: 'Button' },
    '@/components/GlassLoader': { GlassLoader: 'Loader' },
    '@/components/AppleSurface': { appleCardStyle: () => ({}) },
    '@/components/DatePickerField': { DatePickerField: 'DatePicker' },
    '@/constants/i18n': { t: key => key }, '@/constants/theme': themeModule,
    '@/lib/dialog': { confirmAction() {}, notify() {} },
    '@/services/ApiService': { default: { getLOARequests: () => Promise.resolve([]) } },
    '@/store/useAppStore': { has: permission => permission === 'loa.moderate', useAppStore: selector => selector ? selector(state) : state },
    '@/utils/localize': { localized() {} },
  });
  const screen = harness.mount(Absences);
  const findModerationSegment = tree => findElement(tree, node =>
    typeof node.props?.onLayout === 'function'
    && node.props.children?.some(child => child?.props?.accessibilityRole === 'tab'));
  const list = findElement(screen, node => node.type === 'FlatList');
  assert.ok(list, 'absence requests render in a virtualized list');
  const segment = findModerationSegment(list.props.ListHeaderComponent);
  assert.ok(segment, 'moderation tabs render in the list header');
  segment.props.onLayout({ nativeEvent: { layout: { width: 206 } } });
  const updated = harness.update();
  const updatedList = findElement(updated, node => node.type === 'FlatList');
  const controls = findModerationSegment(updatedList.props.ListHeaderComponent);
  assert.ok(controls, 'moderation tabs remain mounted after measuring');
  const [pill, mine, all] = controls.props.children;
  assert.equal(animated.writes.length, 0);
  assert.equal(mine.props.children[0].props.style[1].color, themeModule.getTheme('light').onAction);
  reduced = false;
  harness.update();
  all.props.onPress();
  const selectedScreen = harness.update();
  const selectedList = findElement(selectedScreen, node => node.type === 'FlatList');
  const selectedAll = findElement(selectedList.props.ListHeaderComponent, node =>
    node.props?.accessibilityRole === 'tab' && node.props.accessibilityState?.selected === true);
  assert.ok(selectedAll, 'the all requests tab becomes selected');
  assert.equal(selectedAll.props.children[0].props.style[1].color, themeModule.getTheme('light').onAction);
  assert.equal(animated.writes.at(-1).target, 1);
  assert.equal(animated.writes.at(-1).result.running, true);
  assert.equal(animated.writes.at(-1).config.duration, 140);
  reduced = true;
  harness.update();
  assert.equal(pill.props.style.at(-1)().transform[0].translateX, 100);
  assert.equal(pill.props.style[1].backgroundColor, themeModule.getTheme('light').actionFill);
  mine.props.onPress();
  all.props.onPress();
  mine.props.onPress();
  harness.update();
  assert.equal(pill.props.style.at(-1)().transform[0].translateX, 0);
  reduced = false;
  harness.update();
  assert.equal(animated.writes.at(-1).target, 0);
  assert.equal(animated.writes.at(-1).result.running, true);
  assert.equal(animated.writes.at(-1).config.duration, 140);
  await Promise.resolve();
});
