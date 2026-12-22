flow() { echo "=== $1"; maestro test "$1.yaml" 2>&1; }
shot() { xcrun simctl io booted screenshot "$1.png" > /dev/null 2>&1; }
texts() { maestro hierarchy 2>/dev/null | grep -oE '"(accessibilityText|text)" : "[^"]+"' | sort -u | head -80; }
flow try
xcrun simctl openurl booted studiealarm://check
sleep 5; shot 06-check; sleep 25; echo "=== check done"; date
flow settings
shot 17-after; texts
flow snooze; shot 18-snoozed
sleep 75; shot 19-again; texts
flow widgets; texts
until [ "$(date +%s)" -gt "$(cat alarm)" ]; do sleep 5; done
sleep 8; shot 30-real; texts
for i in 1 2 3; do sleep 30; shot "31-later-$i"; done
