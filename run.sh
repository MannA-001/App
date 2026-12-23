#!/bin/bash
# One of CI's 16 parts, three times: cold cache, warm cache, and with full coverage as on main. Worker counts are the ones in test.yml.
arm=$1; part=$2; workers=3
out=$GITHUB_WORKSPACE/out; setup=$(cd "$(dirname "$0")" && pwd); mkdir -p "$out"; failed=0
one() {
    local name=$1; shift
    (while sleep 1; do awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; done >"$out/$name.mem") & local sampler=$!
    local start; start=$(date +%s.%N)
    npm test -- --silent "--shard=$part/${PARTS:-16}" "--maxWorkers=$workers" --json "--outputFile=$out/$name.json" "$@" >"$out/$name.log" 2>&1; local code=$?
    local end; end=$(date +%s.%N); kill $sampler; [ $code -eq 0 ] || failed=1
    python3 "$setup/compact.py" "$out" "$name" "$arm" "$part" "$workers" "$code" "$(echo "$end - $start" | bc)" | tee -a "$out/summary.txt"
}
export BETWEEN_LOG="$out/between.log"; touch "$BETWEEN_LOG"; python3 "$setup/count-between.py" node_modules/jest-runtime/build/index.js
echo "$(nproc) CPUs, $(free -m | awk '/Mem:/{print $2}') MB memory, $(awk -F: '/model name/{print $2; exit}' /proc/cpuinfo)" | tee "$out/machine.txt"
one cold
one warm
one coverage --coverage "--coverageDirectory=$out/cov"
echo "files refused between tests: $(wc -l <"$BETWEEN_LOG")" | tee -a "$out/machine.txt"
rm -rf "$out/cov"; tail -40 "$out/cold.log"; exit $failed
