import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { addDays, dateKey, dateToHhmm, parseIsoDate } from "../../../../lib/times";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { useEngineState } from "../hooks/useEngine";
import type { Texts } from "../i18n/en";
import { colors } from "./ui";

function dayName(date: string, t: Texts): string {
  const today = new Date();
  if (date === dateKey(today)) return t.today;
  if (date === dateKey(addDays(today, 1))) return t.tomorrow;
  const parsed = parseIsoDate(date);
  return parsed ? t.dayLabel(parsed) : date;
}

/** The next alarm, and the switch for not coming that day. The home screen widget does the same. */
export function AlarmCard() {
  const { config } = useConfig();
  const t = useText();
  const { skipDate, nextWake } = useEngineState();
  const off = skipDate !== null;

  let title: string;
  let text: string;
  if (skipDate) {
    title = t.alarmCard.notComing(dayName(skipDate, t));
    text = t.alarmCard.notComingText;
  } else if (nextWake) {
    title = t.alarmCard.alarm(dayName(nextWake.date, t), dateToHhmm(new Date(nextWake.at)));
    text = `${nextWake.title} · ${nextWake.text}`;
  } else {
    title = t.alarmCard.none;
    text = config.enabled ? t.alarmCard.nothingToGetUpFor : t.alarmCard.turnedOff;
  }

  return (
    <View style={[styles.card, off && { backgroundColor: colors.warning, borderColor: colors.warning }]}>
      <Ionicons
        name={off || !nextWake ? "notifications-off" : "alarm"}
        size={24}
        color={off ? "#fff" : colors.accent}
      />
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, off && { color: "#fff" }]}>{title}</Text>
        <Text style={[styles.text, off && { color: "#fff" }]} numberOfLines={2}>{text}</Text>
      </View>
      {(off || nextWake) && (
        <Pressable
          onPress={() => AlarmEngine?.setSkipping(!off)}
          accessibilityRole="switch"
          accessibilityState={{ checked: off }}
          accessibilityLabel={t.alarmCard.button}
          style={[styles.button, off && { backgroundColor: "#fff", borderColor: "#fff" }]}
        >
          <Text style={[styles.buttonText, off && { color: colors.warning }]}>{off ? t.alarmCard.undo : t.alarmCard.button}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9,
    backgroundColor: "#fff", borderBottomWidth: 1, borderColor: colors.border, minHeight: 62,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  text: { fontSize: 13, color: colors.muted },
  button: { borderWidth: 1, borderColor: colors.accent, borderRadius: 20, paddingHorizontal: 14, minHeight: 40, justifyContent: "center" },
  buttonText: { fontSize: 14, fontWeight: "600", color: colors.accent },
});
