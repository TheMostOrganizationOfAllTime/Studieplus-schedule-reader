import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "./ui";

interface Props {
  mode: "date" | "time";
  value: Date;
  onPick: (value: Date) => void;
  onCancel: () => void;
}

/** Asks for a date or a time. Android has a dialog for that, iOS only the wheels and the calendar inside it. */
export function PickerDialog({ mode, value, onPick, onCancel }: Props) {
  const [chosen, setChosen] = useState(value);
  if (Platform.OS !== "ios") {
    return (
      <DateTimePicker
        value={value}
        mode={mode}
        is24Hour
        firstDayOfWeek={1}
        onValueChange={(_event, date) => onPick(date)}
        onDismiss={onCancel}
      />
    );
  }
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Cancel" />
        <View style={styles.dialog}>
          <DateTimePicker
            value={chosen}
            mode={mode}
            display={mode === "date" ? "inline" : "spinner"}
            locale="en-GB" // 24 hours and weeks from Monday, like the rest of the app
            accentColor={colors.accent}
            themeVariant="light"
            onValueChange={(_event, date) => setChosen(date)}
          />
          <View style={styles.buttons}>
            <Pressable onPress={onCancel} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => onPick(chosen)} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" },
  dialog: { width: 340, backgroundColor: "#fff", borderRadius: 14, padding: 10 },
  buttons: { flexDirection: "row", justifyContent: "flex-end" },
  button: { paddingHorizontal: 18, paddingVertical: 12 },
  buttonText: { color: colors.accent, fontSize: 16, fontWeight: "600" },
});
