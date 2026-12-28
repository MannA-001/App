#!/usr/bin/env bash
# Films the in-app stuck test, then real double-taps by Maestro. Uploads both at once.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WORK=$(dirname "$HERE"); OUT=$WORK/out; REL=ios-rec-bundles; N=$(cat "$HERE/bundle.txt"); JS=$WORK/js
mkdir -p "$OUT" "$JS"; APP=$(cd "$WORK" && cd "$APP" && pwd); PROC=$(basename "$APP" .app)
gh release download "$REL" -R "$GITHUB_REPOSITORY" -p "$N.tar.gz" -O "$WORK/js.tgz" --clobber && tar -xzf "$WORK/js.tgz" -C "$JS" || exit 1
python3 "$HERE/fake-metro.py" "$JS" "$OUT/server.log" > "$OUT/server.out" 2>&1 &
for _ in $(seq 1 30); do curl -sf http://localhost:8081/status && break; sleep 1; done
xcrun simctl privacy "$UDID" grant all "$BUNDLE_ID" || true
send() { tar -czf "$WORK/$1.tgz" -C "$OUT" . && cp "$WORK/$1.tgz" "$WORK/scoverlap-out-$GITHUB_RUN_ID-$RUNNER_LABEL-$1.tar.gz" && gh release upload "$REL" "$WORK/scoverlap-out-$GITHUB_RUN_ID-$RUNNER_LABEL-$1.tar.gz" -R "$GITHUB_REPOSITORY" --clobber; }
xcrun simctl spawn "$UDID" log stream --style compact --level info --predicate "process == \"$PROC\" AND eventMessage CONTAINS \"OVL \"" > "$OUT/ovl.log" 2>&1 &
# Warm-up start: the first one loads the JS
xcrun simctl launch "$UDID" "$BUNDLE_ID"; for _ in $(seq 1 150); do grep -q '"go":1' "$OUT/ovl.log" && break; sleep 2; done
xcrun simctl io "$UDID" screenshot "$OUT/warm.png"; grep -q '"go":1' "$OUT/ovl.log" || { xcrun simctl spawn "$UDID" log show --last 6m --style compact --predicate "process == \"$PROC\"" 2>/dev/null | grep -iE "react|javascript|error" | tail -300 > "$OUT/why.log"; send failed; exit 1; }
xcrun simctl terminate "$UDID" "$BUNDLE_ID"; sleep 2; echo "=== RUN" >> "$OUT/ovl.log"
python3 -c 'import time;print("REC",int(time.time()*1000))' > "$OUT/auto-start.txt"
xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/auto.mov" 2> "$OUT/auto-rec.txt" & REC=$!
sleep 2; xcrun simctl launch "$UDID" "$BUNDLE_ID"
for _ in $(seq 1 450); do sed '1,/=== RUN/d' "$OUT/ovl.log" | grep -q autoDone && break; sleep 2; done
sleep 1; kill -INT $REC; wait $REC; send auto
python3 -c 'import time;print("REC",int(time.time()*1000))' > "$OUT/touch-start.txt"
xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/touch.mov" 2> "$OUT/touch-rec.txt" & REC=$!
maestro --device "$UDID" test -e APP_ID="$BUNDLE_ID" --test-output-dir "$OUT/maestro" "$HERE/touch.yaml" < /dev/null > "$OUT/maestro.txt" 2>&1 & P=$!
(sleep 1200; kill $P) > /dev/null 2>&1 & wait $P; echo "maestro $?" >> "$OUT/maestro.txt"
kill -INT $REC; wait $REC; mv "$OUT/auto.mov" "$WORK/"; send touch; exit 0
