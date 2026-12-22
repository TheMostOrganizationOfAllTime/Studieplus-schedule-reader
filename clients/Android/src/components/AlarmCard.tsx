import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { addDays, dateKey, dateToHhmm, parseIsoDate } from "../../../../lib/times";
import { dayLabel } from "../../../../lib/wake";
import { useConfig } from "../config/ConfigContext";
import { useEngineState } from "../hooks/useEngine";
import { colors } from "./ui";

function dayName(date: string): string {
  const today = new Date();
  if (date === dateKey(today)) return "today";
  if (date === dateKey(addDays(today, 1))) return "tomorrow";
  const parsed = parseIsoDate(date);
  return parsed ? dayLabel(parsed) : date;
}

/** The next alarm, and the switch for not coming that day. The home screen widget does the same. */
export function AlarmCard() {
  const { config } = useConfig();
  const { skipDate, nextWake } = useEngineState();
  const off = skipDate !== null;

  let title: string;
  let text: string;
  if (skipDate) {
    title = `Not coming ${dayName(skipDate)}`;
    text = "No alarm. It turns itself back on after that.";
  } else if (nextWake) {
    title = `Alarm ${dayName(nextWake.date)} at ${dateToHhmm(new Date(nextWake.at))}`;
    text = `${nextWake.title} · ${nextWake.text}`;
  } else {
    title = "No alarm planned";
    text = config.enabled ? "No lessons to get up for this week or next." : "The alarm is turned off in the settings.";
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
          accessibilityLabel="Not coming"
          style={[styles.button, off && { backgroundColor: "#fff", borderColor: "#fff" }]}
        >
          <Text style={[styles.buttonText, off && { color: colors.warning }]}>{off ? "Undo" : "Not coming"}</Text>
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
