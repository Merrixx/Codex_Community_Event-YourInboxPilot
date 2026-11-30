const { createRequire } = require('node:module');
const { dirname, isAbsolute, join } = require('node:path');

// Expo SDK 58 passes absolute Windows paths to tinyglobby during package refactoring.
// The glob parser treats backslashes as escapes and can search the entire drive.
const plugins = createRequire(require.resolve('@expo/config-plugins/package.json'));
const globby = plugins('tinyglobby');
const globSync = globby.globSync;
globby.globSync = (pattern, options) =>
  globSync(typeof pattern === 'string' && isAbsolute(pattern) ? pattern.replaceAll('\\', '/') : pattern, options);

require(join(dirname(require.resolve('expo/package.json')), 'bin', 'cli'));
