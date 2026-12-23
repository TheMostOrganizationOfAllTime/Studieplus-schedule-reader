# Pictures go to the log.
show() {
  sips -Z 900 -s format jpeg -s formatOptions 45 "$1" --out /tmp/s.jpg > /dev/null
  echo "SHOT $(basename "$1" .png | tr ' ' '_') $(base64 -i /tmp/s.jpg)"
}
# Maestro doesn't always start at the first try.
flows() {
  for i in 1 2 3 4; do
    maestro test "$@" > /tmp/flows.log 2>&1; cat /tmp/flows.log
    grep -q "driver not ready" /tmp/flows.log || break
    xcrun simctl shutdown all; xcrun simctl boot "iPhone 17"; xcrun simctl bootstatus "iPhone 17" | tail -1; sleep 30
  done
}
touch /tmp/before
flows try.yaml
maestro hierarchy > /dev/null 2>&1
id=$(xcrun simctl list devices booted -j | grep -m1 -o '"udid" : "[^"]*"' | cut -d'"' -f4)
xcrun simctl shutdown "$id"; sleep 5
python3 place-widgets.py "$id" ~/trial/StudieAlarm.app
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" | tail -1; sleep 45
xcrun simctl spawn "$id" log stream --level debug --predicate '(eventMessage CONTAINS "ToggleSkip" OR eventMessage CONTAINS "AlarmEngine:" OR (eventMessage CONTAINS "studiealarm" AND process IN {"linkd", "chronod", "runningboardd"} AND (eventMessage CONTAINS[c] "error" OR eventMessage CONTAINS[c] "fail" OR eventMessage CONTAINS[c] "launch")))' > /tmp/intents.log 2>&1 &
xcrun simctl io booted screenshot 19-restarted.png
flows widgets.yaml
echo "=== intents"; cut -c1-420 /tmp/intents.log | grep -v "Cache\|Resource" | head -150; plutil -p ~/trial/StudieAlarm.app/Metadata.appintents/extract.actionsdata | head -c 1500; ls ~/trial/StudieAlarm.app/Metadata.appintents
echo "=== texts at the end"; maestro hierarchy 2> /dev/null | grep -oE '"(accessibilityText|text)" : "[^"]+"' | sort -u | head -60
find . ~/.maestro/tests -name "*.png" -newer /tmp/before | sort | while read -r f; do show "$f"; done
