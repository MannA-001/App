#!/usr/bin/env bash
# #107125 on macOS 26 Safari, keystrokes only: save a login, then pick it into a field styled like the sign-in page.
set -x
mkdir -p out
defaults read /Applications/Safari.app/Contents/Info.plist CFBundleShortVersionString > out/safari-version.txt 2>&1; sw_vers >> out/safari-version.txt
n=0; shot() { n=$((n+1)); screencapture -x "out/$(printf %02d $n)-$1.png" 2>>out/err.log; }
key() { osascript -e "tell application \"System Events\" to $1" >> out/key.log 2>&1; }
(cd .safari-rec/site && python3 -m http.server 8000 > ../../out/http.log 2>&1 &)
for i in $(seq 1 30); do curl -sf http://localhost:8000/page.html >/dev/null && break; sleep 1; done; echo "server up after $i s" > out/server.txt
open -a Safari "http://localhost:8000/saved.html"; sleep 20
cat > allow.applescript <<'AS'
repeat 900
  try
    tell application "System Events"
      repeat with p in (every process whose background only is false or name is "UserNotificationCenter")
        try
          repeat with w in windows of p
            repeat with b in (buttons of w whose name is "Allow" or name is "OK")
              click b
              do shell script "echo clicked " & (name of b) & " in " & (name of p) & " >> out/allow.log"
            end repeat
          end repeat
        end try
      end repeat
    end tell
  end try
  delay 0.5
end repeat
AS
osascript allow.applescript > out/allow-run.log 2>&1 &
screencapture -v -V 400 -x out/rec.mov > out/rec.log 2>&1 &
sleep 2
open -a Safari "http://localhost:8000/save.html"; sleep 10; shot save-page
key 'keystroke "tester@example.com"'; key 'key code 48'; key 'keystroke "Fixture-Pass-1"'; key 'key code 36'
sleep 4; shot save-prompt
key 'key code 36'
sleep 2; shot saved
dump() { osascript -e 'tell application "System Events" to get {name, role} of (every UI element of every window of every process whose background only is false)' > "out/ax-$1.txt" 2>&1; }
for v in main noclip fix; do
  open -a Safari "http://localhost:8000/page.html?v=$v"; sleep 10; shot "$v-loaded"
  key 'keystroke "t"'; sleep 2; shot "$v-typed"
  key 'key code 125'; sleep 1; shot "$v-down"
  key 'key code 36'; sleep 2; shot "$v-picked"; dump "$v-picked"
  osascript -e 'tell application "System Events"' -e 'repeat with p in every process' -e 'try' -e 'repeat with w in windows of p' -e 'repeat with b in (buttons of w whose name is "Cancel")' -e 'click b' -e 'do shell script "echo cancel in " & (name of p) & " >> out/cancel.log"' -e 'end repeat' -e 'end repeat' -e 'end try' -e 'end repeat' -e 'end tell' >> out/key.log 2>&1
  for k in 1 2 3; do sleep 0.7; shot "$v-after-cancel-$k"; done
  key 'key code 124'
  for k in 1 2 3; do sleep 0.7; shot "$v-deselected-$k"; done
  key 'keystroke "w" using command down'; sleep 1
done
pkill -INT screencapture; sleep 3
ls -la out
