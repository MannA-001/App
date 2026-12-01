#!/usr/bin/env bash
# Repro of #107125 in real Safari: pick a saved login, cancel the password prompt, watch the email field.
set -x
mkdir -p out
defaults read /Applications/Safari.app/Contents/Info.plist CFBundleShortVersionString > out/safari-version.txt 2>&1; sw_vers >> out/safari-version.txt
URL=${URL:-https://staging.new.expensify.com/}
n=0; shot() { n=$((n+1)); screencapture -x "out/$(printf %02d $n)-$1.png" 2>>out/err.log; }
osa() { osascript "$@" 2>&1; }
js() { osa -e "with timeout of 15 seconds" -e "tell application \"Safari\" to do JavaScript \"$1\" in front document" -e "end timeout"; }
for d in com.apple.Safari "$HOME/Library/Containers/com.apple.Safari/Data/Library/Preferences/com.apple.Safari"; do
  defaults write "$d" AllowJavaScriptFromAppleEvents -bool true
  defaults write "$d" IncludeDevelopMenu -bool true
  defaults write "$d" AutoFillPasswords -bool true
done 2> out/defaults.log
security add-internet-password -a "tester@example.com" -s "staging.new.expensify.com" -r "htps" -w "Fixture-Pass-1" -U 2>&1 | tee out/keychain.log
security find-internet-password -s "staging.new.expensify.com" >> out/keychain.log 2>&1
# Click Allow / OK on any consent dialog for the whole run
cat > allow.applescript <<'AS'
repeat 400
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
screencapture -v -V 150 -x out/rec.mov > out/rec.log 2>&1 &
open -a Safari "$URL"
sleep 25; shot loaded
js "document.title" > out/js-title.txt
osa -e 'tell application "System Events" to tell process "Safari" to click (first button of (entire contents of front window) whose name is "Reject all")' > out/reject.log
sleep 2
js "var b=[...document.querySelectorAll('button,div[role=button]')].find(e=>e.textContent.trim()==='Reject all'); b&&b.click(); !!b" >> out/reject.log
sleep 2
# Let Safari itself save a login for this site: a real form, typed keys, then "Save Password"
js "document.open();document.write('<form method=get action=/ style=padding:40px><input id=su name=username autocomplete=username><input id=sp name=password type=password autocomplete=current-password><button>Log in</button></form>');document.close();document.getElementById('su').focus();true" > out/save.log
sleep 1
osa -e "tell application \"System Events\" to keystroke \"tester@example.com\"" >> out/save.log
osa -e "tell application \"System Events\" to key code 48" >> out/save.log
osa -e "tell application \"System Events\" to keystroke \"Fixture-Pass-1\"" >> out/save.log
osa -e "tell application \"System Events\" to key code 36" >> out/save.log
sleep 4; shot save-prompt
osa -e "tell application \"System Events\" to tell process \"Safari\" to get name of every button of (entire contents of front window)" > out/save-buttons.txt
osa -e "tell application \"System Events\" to key code 36" >> out/save.log
sleep 2; shot saved
open -a Safari "$URL"; sleep 20; shot reloaded

STATE="var i=document.querySelector('input'); var s=i&&getComputedStyle(i); JSON.stringify({value:i&&i.value, autofill:i&&(()=>{try{return i.matches(':-webkit-autofill')}catch(e){return 'err'}})(), obscured:i&&(()=>{try{return i.matches(':-webkit-autofill-and-obscured')}catch(e){return 'err'}})(), focus:document.activeElement===i, fill:s&&s.webkitTextFillColor, color:s&&s.color, bg:s&&s.backgroundColor, clip:s&&s.webkitBackgroundClip, opacity:s&&s.opacity, bodyClass:document.body.className})"
js "var i=document.querySelector('input'); i.focus(); var r=i.getBoundingClientRect(); JSON.stringify([r.x,r.y,r.width,r.height, window.screenX, window.screenY, window.outerHeight-window.innerHeight])" > out/field.txt
cat out/field.txt
shot focused
osa -e "tell application \"System Events\" to click at {486, 412}" > out/key.log
sleep 1
osa -e "tell application \"System Events\" to keystroke \"t\"" >> out/key.log
sleep 3; shot typed
js "$STATE" > out/state-typed.txt
osa -e 'tell application "System Events" to tell process "Safari" to get {name, role, description} of (entire contents of front window)' > out/ax-typed.txt
dumpax() { for p in $(osa -e "tell application \"System Events\" to get name of every process" | tr "," "
" | sed "s/^ //" | grep -iE "Safari|AutoFill|Password|coreauth|SecurityAgent|UserNotif"); do echo "== $p"; osa -e "tell application \"System Events\" to tell process \"$p\" to get {name, role, description, value} of (entire contents of every window)" | tr "," "
" | grep -viE "^ *(missing value|group|scroll area|splitter|toolbar)? *$" | head -80; done; }
dumpax > out/ax-typed-windows.txt 2>&1
osa -e "tell application \"System Events\" to click at {613, 415}" >> out/key.log
sleep 2; shot keyicon
dumpax > out/ax-keyicon.txt 2>&1
osa -e "tell application \"System Events\" to key code 125" >> out/key.log
sleep 1; shot down
osa -e 'tell application "System Events" to key code 36' >> out/key.log
sleep 3; shot picked
js "$STATE" > out/state-picked.txt
osa -e 'tell application "System Events" to get name of every process whose background only is false' > out/procs-picked.txt
for p in $(osa -e 'tell application "System Events" to get name of every process' | tr ',' '\n' | sed 's/^ //' | grep -iE "Safari|coreauth|SecurityAgent|Password|LocalAuthentication|UserNotif"); do echo "== $p"; osa -e "tell application \"System Events\" to tell process \"$p\" to get {name, role} of (entire contents of every window)"; done > out/ax-picked.txt 2>&1
sleep 1; shot prompt
osa -e "tell application \"System Events\"" -e "repeat with p in every process" -e "try" -e "repeat with w in windows of p" -e "repeat with b in (buttons of w whose name is \"Cancel\")" -e "click b" -e "do shell script \"echo cancel clicked in \" & (name of p) & \" >> out/cancel.log\"" -e "end repeat" -e "end repeat" -e "end try" -e "end repeat" -e "end tell" >> out/key.log
sleep 1; shot selected; js "$STATE" > out/state-after.txt
osa -e "tell application \"System Events\" to key code 124" >> out/key.log
for k in 1 2 3; do sleep 0.7; shot "deselected-$k"; js "$STATE" >> out/state-after.txt; done
osa -e "tell application \"System Events\" to click at {1100, 850}" >> out/key.log
for k in 1 2 3; do sleep 0.7; shot "blurred-$k"; js "$STATE" >> out/state-after.txt; done
pkill -INT screencapture; sleep 3
ls -la out
