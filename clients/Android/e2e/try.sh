# All flows in one session, because starting Maestro takes minutes on a slow machine. Pictures go to the log.
show() {
  sips -Z 900 -s format jpeg -s formatOptions 45 "$1" --out /tmp/s.jpg > /dev/null
  echo "SHOT $(basename "$1" .png | tr ' ' '_') $(base64 -i /tmp/s.jpg)"
}
touch /tmp/before
maestro test try.yaml settings.yaml snooze.yaml widgets.yaml check-first.yaml check-later.yaml alarm.yaml 2>&1
echo "=== texts at the end"; maestro hierarchy 2> /dev/null | grep -oE '"(accessibilityText|text)" : "[^"]+"' | sort -u | head -60
find . ~/.maestro/tests -name "*.png" -newer /tmp/before | sort | while read -r f; do show "$f"; done
