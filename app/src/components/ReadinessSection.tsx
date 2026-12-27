import { Platform, Text, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { useReadiness } from "../hooks/useEngine";
import { useText } from "../i18n";
import { useColors } from "./colors";
import { Button, Section, useUi } from "./ui";

const iOS = Platform.OS === "ios";

/** Lists what the phone still blocks. Shows nothing when all is well. */
export function ReadinessSection() {
  const colors = useColors();
  const ui = useUi();
  const t = useText().readiness;
  const { readiness, askNotifications } = useReadiness();
  const missing = [
    !readiness.notifications && {
      text: iOS ? t.notificationsIos : t.notifications,
      button: t.allowNotifications,
      fix: askNotifications,
    },
    !readiness.exactAlarms && {
      text: iOS ? t.alarmsIos : t.alarms,
      button: iOS ? t.allowAlarmsIos : t.allowAlarms,
      fix: () => AlarmEngine?.openSettings("exactAlarms"),
    },
    !readiness.fullScreen && {
      text: t.fullScreen,
      button: t.allowFullScreen,
      fix: () => AlarmEngine?.openSettings("fullScreen"),
    },
    !readiness.background && {
      text: iOS ? t.backgroundIos : t.background,
      button: t.allowBackground,
      fix: () => AlarmEngine?.openSettings("background"),
    },
  ].filter((m) => m !== false);
  if (missing.length === 0) return null;

  return (
    <Section title={t.title}>
      {missing.map((m) => (
        <View key={m.button} style={{ marginBottom: 12 }}>
          <Text style={[ui.label, { color: colors.warning }]}>{m.text}</Text>
          <Button title={m.button} onPress={() => void m.fix()} />
        </View>
      ))}
    </Section>
  );
}
