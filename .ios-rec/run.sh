#!/usr/bin/env bash
# Runs every line of tasks.txt ("<task> <bundle> <flow file> <mode>") and uploads each result to the release at once.
# Then waits for more: a h2-next-<run id>.tar.gz asset with a new tasks.txt and files, or a file named stop in it.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WORK=$(dirname "$HERE"); OUT=$WORK/out; REL=ios-rec-bundles
mkdir -p "$OUT" "$WORK/js"
CURRENT='' METRO='' FAILED=0
APP=$(cd "$WORK" && cd "$APP" && pwd)

put() { # uploads one folder of out/ as h2-out-<run>-<runner>-<name>.tar.gz
  tar -czf "$OUT.tgz" -C "$OUT" "$1"
  cp "$OUT.tgz" "$WORK/h2-out-$GITHUB_RUN_ID-$RUNNER_LABEL-$1.tar.gz"
  gh release upload "$REL" "$WORK/h2-out-$GITHUB_RUN_ID-$RUNNER_LABEL-$1.tar.gz" -R "$GITHUB_REPOSITORY" --clobber
}

use_bundle() {
  [ "$1" = "$CURRENT" ] && return 0
  local js=$WORK/js/$1
  if [ ! -f "$js/main.hbc" ]; then
    mkdir -p "$js"
    for _ in $(seq 1 20); do
      gh release download "$REL" -R "$GITHUB_REPOSITORY" -p "$1.tar.gz" -O "$js.tar.gz" --clobber && tar -xzf "$js.tar.gz" -C "$js" && break
      sleep 15
    done
  fi
  [ -f "$js/main.hbc" ] || return 1
  [ -n "$METRO" ] && kill "$METRO" && wait "$METRO" 2>/dev/null
  python3 "$HERE/fake-metro.py" "$js" "$OUT/server.log" > "$OUT/server.out" 2>&1 &
  METRO=$!
  for _ in $(seq 1 30); do curl -sf http://localhost:8081/status && break; sleep 1; done
  xcrun simctl uninstall "$UDID" "$BUNDLE_ID"
  xcrun simctl install "$UDID" "$APP" || return 1
  # Unrecorded warm-up: the first start loads the JS, and a wrong first screen fails here instead of in every flow
  maestro --device "$UDID" test --driver-host-port 22087 -e APP_ID="$BUNDLE_ID" "$HERE/warm.yaml" < /dev/null > "$OUT/warm.txt" 2>&1 || return 1
  CURRENT=$1
}

run_task() {
  local name=$1 d=$OUT/$1 logs rec pid status
  echo "::group::$name"; rm -rf "$d"; mkdir -p "$d"; cp "$OUT/device.txt" "$d/"
  printf '%s' "${4:-one}" > "$OUT/mode.txt"; echo "$d" > "$OUT/task-dir.txt"
  if use_bundle "$2"; then
    xcrun simctl spawn "$UDID" log stream --style compact --level info --predicate 'subsystem == "com.facebook.react.log"' > "$d/app-stream.log" 2>&1 &
    logs=$!
    xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$d/raw.mov" &
    rec=$!
    sleep 2
    # No pipe here: a driver process that outlives Maestro would keep it open and hang the job
    (cd "$d" && exec maestro --device "$UDID" test --driver-host-port 22087 --no-reinstall-driver -e APP_ID="$BUNDLE_ID" --test-output-dir "$d/maestro" "$HERE/$3") < /dev/null > "$d/maestro.txt" 2>&1 &
    pid=$!
    (sleep 1500; kill "$pid") > /dev/null 2>&1 &
    wait "$pid"; status=$?
    cat "$d/maestro.txt"
    sleep 1
    xcrun simctl io "$UDID" screenshot "$d/final.png"
    kill -INT "$rec"; (sleep 30; kill -9 "$rec") > /dev/null 2>&1 &
    wait "$rec"; kill "$logs"
  else
    status=99
    xcrun simctl io "$UDID" screenshot "$d/final.png"; cp "$OUT/warm.txt" "$d/"
  fi
  tail -60 "$OUT/server.log" > "$d/server-tail.log"
  echo "$status" > "$d/exit.txt"; [ "$status" = 0 ] || FAILED=1
  put "$name"
  echo "::endgroup::"; echo "$name exit $status"
}

run_list() { while read -r name bundle flow mode <&3; do [ -n "$name" ] && run_task "$name" "$bundle" "$flow" "$mode"; done 3< "$1"; }

# Start the test driver once and see on which port it listens and how many frames a recording has
probe() {
  mkdir -p "$OUT/probe"; cp "$OUT/device.txt" "$OUT/probe/"; sysctl -n machdep.cpu.brand_string hw.ncpu hw.memsize > "$OUT/probe/machine.txt"
  xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/probe/raw.mov" & local rec=$!
  maestro --device "$UDID" test "$HERE/probe.yaml" < /dev/null > "$OUT/probe/maestro.txt" 2>&1 & local pid=$!
  for _ in $(seq 1 200); do kill -0 "$pid" 2>/dev/null || break; lsof -nP -iTCP -sTCP:LISTEN > "$OUT/probe/ports.txt" 2>&1; sleep 3; done
  wait "$pid"; echo $? > "$OUT/probe/exit.txt"
  kill -INT "$rec"; wait "$rec"; put probe
}
[ -f "$HERE/do-probe" ] && probe

[ -s "$HERE/tasks.txt" ] && run_list "$HERE/tasks.txt"
LAST='' IDLE=0
while [ "$IDLE" -lt 360 ]; do
  ID=$(gh release view "$REL" -R "$GITHUB_REPOSITORY" --json assets -q ".assets[]|select(.name==\"h2-next-$GITHUB_RUN_ID.tar.gz\")|.id")
  if [ -n "$ID" ] && [ "$ID" != "$LAST" ]; then
    LAST=$ID IDLE=0 FAILED=0
    rm -f "$HERE/tasks.txt"
    gh release download "$REL" -R "$GITHUB_REPOSITORY" -p "h2-next-$GITHUB_RUN_ID.tar.gz" -O "$WORK/next.tgz" --clobber && tar -xzf "$WORK/next.tgz" -C "$HERE"
    [ -f "$HERE/stop" ] && break
    [ -f "$HERE/restart-server" ] && { rm "$HERE/restart-server"; CURRENT=''; }
    [ -f "$HERE/tasks.txt" ] && run_list "$HERE/tasks.txt"
  fi
  IDLE=$((IDLE + 1)); sleep 15
done
exit "$FAILED"
