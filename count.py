# Test run only: writes down every dynamic import that reaches Jest's callback, and with what kind of code.
p = 'node_modules/jest-runtime/build/index.js'; s = open(p).read(); a = 'importModuleDynamically: async (specifier, _function, importAttributes, ...rest) => {'
assert s.count(a) == 1
open(p, 'w').write(s.replace(a, a + "\n          require('node:fs').appendFileSync(process.env.IMPORT_LOG, JSON.stringify({specifier: String(specifier), file: scriptFilename}) + '\\n');"))
