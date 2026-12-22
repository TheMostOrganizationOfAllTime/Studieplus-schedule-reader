# All flows in one session, because starting Maestro takes minutes on a slow machine. Pictures go to the log.
show() {
  sips -Z 900 -s format jpeg -s formatOptions 45 "$1" --out /tmp/s.jpg > /dev/null
  echo "SHOT $(basename "$1" .png | tr ' ' '_') $(base64 -i /tmp/s.jpg)"
}
touch /tmp/before
maestro test try.yaml check.yaml settings.yaml snooze.yaml widgets.yaml alarm.yaml 2>&1 &
maestro=$!
# A picture every half minute as well, in case Maestro gets stuck.
for i in $(seq 10 89); do
  sleep 30
  kill -0 $maestro 2> /dev/null || break
  perl -e 'alarm shift; exec @ARGV' 20 xcrun simctl io booted screenshot "/tmp/tick-$i.png" > /dev/null 2>&1
done
kill $maestro 2> /dev/null
{ find . ~/.maestro/tests -name "*.png" -newer /tmp/before; ls /tmp/tick-*.png; } | sort | while read -r f; do show "$f"; done
