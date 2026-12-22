maestro test try.yaml
shot() { xcrun simctl io booted screenshot "$1.png" > /dev/null 2>&1; }
shot 06-before
for i in 1 2 3 4 5 6 7 8 9 10; do sleep 15; shot "07-wait-$i"; done
