import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(new URL('../package.json', import.meta.url));

test('installed screens exports the native tabs required by Expo Router', () => {
  const root = dirname(require.resolve('react-native-screens/package.json'));
  const source = ts.createSourceFile('index.tsx', readFileSync(join(root, 'src/index.tsx'), 'utf8'), ts.ScriptTarget.Latest);
  assert.ok(source.statements.some(statement =>
    ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
      && statement.moduleSpecifier.text === './components/tabs'
  ), 'react-native-screens must reexport its native tabs');

  const tabs = ts.createSourceFile('tabs.ts', readFileSync(join(root, 'src/components/tabs/index.ts'), 'utf8'), ts.ScriptTarget.Latest);
  const tabsExport = tabs.statements.find(statement =>
    ts.isVariableStatement(statement) && statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)
      && statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === 'Tabs')
  );
  assert.ok(tabsExport, 'Expo Router requires react-native-screens to export Tabs');
  const declaration = tabsExport.declarationList.declarations.find(item => ts.isIdentifier(item.name) && item.name.text === 'Tabs');
  assert.ok(declaration.initializer && ts.isObjectLiteralExpression(declaration.initializer));
  const components = new Set(declaration.initializer.properties
    .filter(ts.isPropertyAssignment)
    .map(property => property.name.getText(tabs)));
  for (const component of ['Host', 'Screen']) {
    assert.ok(components.has(component), `Expo Router requires Tabs.${component}`);
  }
});
