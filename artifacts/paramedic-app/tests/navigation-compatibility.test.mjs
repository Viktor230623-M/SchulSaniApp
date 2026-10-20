import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(new URL('../package.json', import.meta.url));

test('installed screens retains the native tab components required by Expo Router 6', () => {
  const root = dirname(require.resolve('react-native-screens/package.json'));
  const source = ts.createSourceFile('index.tsx', readFileSync(join(root, 'src/index.tsx'), 'utf8'), ts.ScriptTarget.Latest);
  const exports = new Set(source.statements.flatMap(statement =>
    ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.exportClause && ts.isNamedExports(statement.exportClause)
      ? statement.exportClause.elements.filter(element => !element.isTypeOnly).map(element => element.name.text)
      : []
  ));
  for (const component of ['BottomTabs', 'BottomTabsScreen']) {
    assert.ok(exports.has(component), `Expo Router 6 requires react-native-screens to export ${component}`);
  }
});
