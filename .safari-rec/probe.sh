#!/usr/bin/env bash
# Each step logs and keeps going, so one run shows what works on the runner.
set -x
mkdir -p out
URL=${URL:-https://staging.new.expensify.com/}
shot() { screencapture -x "out/$1.png" 2>>out/err.log || echo "screencapture failed: $1" >> out/err.log; }
sw_vers; whoami; /usr/bin/safaridriver --version
echo "== TCC rows"; sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" "select service,client,auth_value from access" > out/tcc-system.txt 2>&1
sqlite3 "$HOME/Library/Application Support/com.apple.TCC/TCC.db" "select service,client,auth_value from access" > out/tcc-user.txt 2>&1
echo "== Safari prefs"
for d in com.apple.Safari "$HOME/Library/Containers/com.apple.Safari/Data/Library/Preferences/com.apple.Safari"; do
  defaults write "$d" AllowJavaScriptFromAppleEvents -bool true
  defaults write "$d" IncludeDevelopMenu -bool true
  defaults write "$d" AutoFillPasswords -bool true
  defaults write "$d" AutoFillFromAddressBook -bool true
  defaults write "$d" AutoFillMiscellaneousForms -bool true
done 2> out/defaults.log
defaults write com.apple.Safari.SandboxBroker ShowDevelopMenu -bool true 2>>out/defaults.log
echo "== keychain"
security add-internet-password -a "tester@example.com" -s "staging.new.expensify.com" -r "htps" -w "Fixture-Pass-1" -U 2>&1 | tee out/keychain.log
security add-internet-password -a "tester@example.com" -s "new.expensify.com" -r "htps" -w "Fixture-Pass-1" -U 2>&1 | tee -a out/keychain.log
echo "== open Safari"
open -a Safari "$URL"
sleep 25
shot 01-loaded
osascript -e 'tell application "Safari" to get name of front document' > out/osa-docname.txt 2>&1
osascript -e 'tell application "Safari" to do JavaScript "document.title + \" | \" + location.href + \" | inputs=\" + document.querySelectorAll(\"input\").length" in front document' > out/osa-js.txt 2>&1
echo "== System Events"
osascript -e 'tell application "System Events" to get name of every process whose frontmost is true' > out/osa-se.txt 2>&1
osascript -e 'tell application "Safari" to activate' -e 'tell application "Safari" to do JavaScript "var i=document.querySelector(\"input[autocomplete=username], input\"); i && i.focus(); !!i" in front document' > out/osa-focus.txt 2>&1
sleep 1
osascript -e 'tell application "System Events" to keystroke "t"' > out/osa-key.txt 2>&1
sleep 3
shot 02-typed
osascript -e 'tell application "System Events" to tell process "Safari" to get entire contents of front window' > out/osa-ax.txt 2>&1 || true
head -c 20000 out/osa-ax.txt > out/osa-ax-head.txt
ls -la out
