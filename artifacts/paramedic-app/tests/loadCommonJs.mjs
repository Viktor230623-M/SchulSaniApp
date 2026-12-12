import Module from 'node:module';
import path from 'node:path';

export function loadCommonJs(source, filename, requireOverride) {
  const loaded = new Module(filename);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  if (requireOverride) loaded.require = requireOverride;
  loaded._compile(source, filename);
  return loaded.exports;
}
