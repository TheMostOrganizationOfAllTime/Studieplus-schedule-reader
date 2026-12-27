import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { themed, useColors } from "./colors";

interface Props {
  mode: "date" | "time";
  value: Date;
  onPick: (value: Date) => void;
  onCancel: () => void;
}

/** Asks for a date or a time. Android has a dialog for that, iOS only the wheels and the calendar inside it. */
export function PickerDialog({ mode, value, onPick, onCancel }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const { config } = useConfig();
  const t = useText();
  const [chosen, setChosen] = useState(value);
  if (Platform.OS !== "ios") {
    return (
      <DateTimePicker
        value={value}
        mode={mode}
        is24Hour
        firstDayOfWeek={1}
        positiveButton={{ label: t.ok }}
        negativeButton={{ label: t.cancel }}
        onValueChange={(_event, date) => onPick(date)}
        onDismiss={onCancel}
      />
    );
  }
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel={t.cancel} />
        <View style={styles.dialog}>
          <DateTimePicker
            value={chosen}
            mode={mode}
            display={mode === "date" ? "inline" : "spinner"}
            locale={t.locale}
            accentColor={colors.accent}
            themeVariant={config.darkMode ? "dark" : "light"}
            onValueChange={(_event, date) => setChosen(date)}
          />
          <View style={styles.buttons}>
            <Pressable onPress={onCancel} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>{t.cancel}</Text>
            </Pressable>
            <Pressable onPress={() => onPick(chosen)} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>{t.ok}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.backdrop },
  dialog: { width: 340, backgroundColor: colors.card, borderRadius: 14, padding: 10 },
  buttons: { flexDirection: "row", justifyContent: "flex-end" },
  button: { paddingHorizontal: 18, paddingVertical: 12 },
  buttonText: { color: colors.accent, fontSize: 16, fontWeight: "600" },
}));
