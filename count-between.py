# Test run only: writes down every time Jest refuses to load a file because no test or hook is running.
import sys
p = sys.argv[1]; s = open(p).read(); a = "  throwIfBetweenTests(message) {\n    if (this.state === 'betweenTests') {\n"
assert s.count(a) == 1
open(p, 'w').write(s.replace(a, a + "      if (process.env.BETWEEN_LOG) require('node:fs').appendFileSync(process.env.BETWEEN_LOG, JSON.stringify({message, stack: (new Error().stack || '').split('\\n').slice(2, 24)}) + '\\n');\n"))
