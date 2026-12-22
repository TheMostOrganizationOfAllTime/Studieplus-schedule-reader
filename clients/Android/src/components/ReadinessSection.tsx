import { Text, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { useReadiness } from "../hooks/useEngine";
import { Button, Section, colors, ui } from "./ui";

/** Lists what Android still blocks. Shows nothing when all is well. */
export function ReadinessSection() {
  const { readiness, askNotifications } = useReadiness();
  const missing = [
    !readiness.notifications && {
      text: "Notifications are off. Without them the alarm can't show on the screen.",
      button: "Allow notifications",
      fix: askNotifications,
    },
    !readiness.exactAlarms && {
      text: "The app may not set exact alarms, so you could be woken late.",
      button: "Allow exact alarms",
      fix: () => AlarmEngine?.openSettings("exactAlarms"),
    },
    !readiness.fullScreen && {
      text: "The alarm can't cover the lock screen.",
      button: "Allow full screen",
      fix: () => AlarmEngine?.openSettings("fullScreen"),
    },
    !readiness.background && {
      text: "Android may stop the app to save battery, and then it can't check for changes at night.",
      button: "Allow in the background",
      fix: () => AlarmEngine?.openSettings("background"),
    },
  ].filter((m) => m !== false);
  if (missing.length === 0) return null;

  return (
    <Section title="Make sure the alarm works">
      {missing.map((m) => (
        <View key={m.button} style={{ marginBottom: 12 }}>
          <Text style={[ui.label, { color: colors.warning }]}>{m.text}</Text>
          <Button title={m.button} onPress={() => void m.fix()} />
        </View>
      ))}
    </Section>
  );
}
