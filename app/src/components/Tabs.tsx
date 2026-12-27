import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useText } from "../i18n";
import { themed, useColors } from "./colors";
import type { IconName } from "./ui";

export type Tab = "schedule" | "assignments";

const icons: Record<Tab, [active: IconName, other: IconName]> = {
  schedule: ["calendar", "calendar-outline"],
  assignments: ["document-text", "document-text-outline"],
};

/** Switches between the main screens, at the bottom of them. */
export function Tabs({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const t = useText();
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {(Object.keys(icons) as Tab[]).map((name) => {
        const active = name === tab;
        const color = active ? colors.accent : colors.muted;
        return (
          <Pressable
            key={name}
            onPress={() => onChange(name)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            android_ripple={{ color: colors.border }}
            style={styles.tab}
          >
            <Ionicons name={icons[name][active ? 0 : 1]} size={23} color={color} />
            <Text style={[styles.label, { color }, active && { fontWeight: "700" }]}>{t[name].title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.gutterLine },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 54, gap: 2 },
  label: { fontSize: 12 },
}));
