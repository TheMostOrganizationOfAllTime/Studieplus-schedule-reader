import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useText } from "../i18n";
import { themed } from "./colors";
import type { IconName } from "./ui";

interface HeaderAction {
  icon: IconName;
  label: string;
  onPress: () => void;
}

interface Props {
  title: string;
  onBack?: () => void;
  actions?: HeaderAction[];
}

export function Header({ title, onBack, actions = [] }: Props) {
  const styles = useStyles();
  const t = useText();
  const button = ({ icon, label, onPress }: HeaderAction) => (
    <Pressable
      key={label}
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
    >
      <Ionicons name={icon} size={24} color="#fff" />
    </Pressable>
  );
  return (
    <View style={styles.header}>
      {onBack && button({ icon: "arrow-back", label: t.back, onPress: onBack })}
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      {actions.map(button)}
    </View>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56,
    paddingHorizontal: 12, backgroundColor: colors.header,
  },
  title: { flex: 1, fontSize: 20, fontWeight: "700", color: "#fff", marginLeft: 4 },
  button: { padding: 6 },
}));
