# Keeps only what the comparison needs: each test's result, and which statements, functions and branches ran.
import gzip, hashlib, json, os, sys
out, name, arm, part, workers, code, seconds = sys.argv[1:8]
path = f'{out}/{name}.json'; short = lambda p: p.split('/App/', 1)[-1]
mem = [int(x) for x in open(f'{out}/{name}.mem').read().split()] or [0]; row = dict(arm=arm, part=int(part), run=name, workers=int(workers), exit=int(code), seconds=round(float(seconds), 1), least_free_mb=min(mem), start_free_mb=mem[0])
if os.path.exists(path):
    j = json.load(open(path)); tests = {}
    for f in j['testResults']: tests[short(f['name'])] = dict(status=f['status'], tests=[[a['fullName'], a['status']] for a in f['assertionResults']], message=(f.get('message') or '')[:3000] if f['status'] != 'passed' else '', ms=f['endTime'] - f['startTime'])
    row.update(files=len(tests), passed=j['numPassedTests'], failed=j['numFailedTests'], files_failed=j['numFailedTestSuites'], skipped=j['numPendingTests'])
    gzip.open(f'{out}/{name}.tests.json.gz', 'wt').write(json.dumps(tests)); os.remove(path)
cov = f'{out}/cov/coverage-final.json'
if name == 'coverage' and os.path.exists(cov):
    d = {}
    for p, v in json.load(open(cov)).items():
        ran = lambda m: ''.join('1' if n else '0' for n in m); d[short(p)] = dict(s=ran(v['s'].values()), f=ran(v['f'].values()), b=ran([n for x in v['b'].values() for n in x]), counts=hashlib.sha1(json.dumps([v['s'], v['f'], v['b']]).encode()).hexdigest()[:12])
    gzip.open(f'{out}/coverage.map.json.gz', 'wt').write(json.dumps(d)); row['covered_files'] = len(d)
print(json.dumps(row))
