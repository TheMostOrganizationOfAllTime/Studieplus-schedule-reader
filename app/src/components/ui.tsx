import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useText } from "../i18n";
import { themed, useColors } from "./colors";

export const useUi = themed((colors) => StyleSheet.create({
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 8, fontSize: 16,
    color: colors.text, backgroundColor: colors.card,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  label: { fontSize: 16, color: colors.text },
  error: { color: colors.danger, marginTop: 4 },
}));

export function Section(props: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.description && <Text style={styles.description}>{props.description}</Text>}
      {props.children}
    </View>
  );
}

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function IconButton(props: { name: IconName; onPress: () => void; color?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable onPress={props.onPress} hitSlop={8} style={styles.iconButton}>
      <Ionicons name={props.name} size={24} color={props.color ?? colors.accent} />
    </Pressable>
  );
}

export function Button(props: { title: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={[styles.button, props.disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.buttonText}>{props.title}</Text>
    </Pressable>
  );
}

/** A line with a label on the left and a control on the right. */
export function Row(props: { label: string; hint?: string; children: ReactNode }) {
  const styles = useStyles();
  const ui = useUi();
  return (
    <View style={[ui.row, { minHeight: 44 }]}>
      <View style={{ flex: 1 }}>
        <Text style={ui.label}>{props.label}</Text>
        {props.hint && <Text style={styles.hint}>{props.hint}</Text>}
      </View>
      {props.children}
    </View>
  );
}

export function Toggle(props: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  const colors = useColors();
  return (
    <Row label={props.label} hint={props.hint}>
      <Switch
        value={props.value}
        onValueChange={props.onChange}
        accessibilityLabel={props.label}
        trackColor={{ true: colors.selected, false: colors.trackOff }}
        thumbColor={props.value ? colors.thumbOn : colors.thumbOff}
      />
    </Row>
  );
}

/** A number with buttons to change it. */
export function Stepper(props: {
  label: string; hint?: string; value: number; onChange: (v: number) => void;
  unit: string; step?: number; min?: number; max?: number;
}) {
  const colors = useColors();
  const styles = useStyles();
  const t = useText();
  const { value, step = 5, min = 0, max = 600 } = props;
  const to = (v: number) => props.onChange(Math.min(max, Math.max(min, v)));
  const button = (name: IconName, next: number, off: boolean, label: string) => (
    <Pressable
      onPress={() => to(next)}
      disabled={off}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${props.label}: ${label}`}
      style={{ opacity: off ? 0.3 : 1 }}
    >
      <Ionicons name={name} size={32} color={colors.accent} />
    </Pressable>
  );
  return (
    <Row label={props.label} hint={props.hint}>
      {button("remove-circle-outline", value - step, value <= min, t.less)}
      <Text style={styles.stepperValue}>{value} {props.unit}</Text>
      {button("add-circle-outline", value + step, value >= max, t.more)}
    </Row>
  );
}

/** Opens another page. */
export function LinkRow(props: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      android_ripple={{ color: colors.border }}
      style={styles.linkRow}
    >
      <Ionicons name={props.icon} size={24} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={ui.label}>{props.label}</Text>
        {props.hint && <Text style={styles.hint} numberOfLines={1}>{props.hint}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** Shows the choice, and the other options below it when tapped. */
export function Dropdown<T extends string>(props: {
  icon: IconName; label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const chosen = props.options.find((o) => o.value === props.value)?.label ?? "";
  return (
    <View style={styles.dropdown}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={`${props.label}: ${chosen}`}
        accessibilityState={{ expanded: open }}
        android_ripple={{ color: colors.border }}
        style={styles.dropdownRow}
      >
        <Ionicons name={props.icon} size={22} color={colors.accent} />
        <Text style={[ui.label, { flex: 1 }]}>{chosen}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.muted} />
      </Pressable>
      {open && props.options.map((o) => {
        const active = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              setOpen(false);
              if (!active) props.onChange(o.value);
            }}
            accessibilityRole="menuitem"
            accessibilityState={{ selected: active }}
            android_ripple={{ color: colors.border }}
            style={[styles.dropdownRow, styles.dropdownOption, active && { backgroundColor: colors.gutter }]}
          >
            <Text style={[ui.label, { flex: 1 }]}>{o.label}</Text>
            {active && <Ionicons name="checkmark" size={20} color={colors.accent} />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.segmented}>
      {props.options.map((o) => {
        const active = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => props.onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text style={{ color: active ? "#fff" : colors.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  section: {
    backgroundColor: colors.card, borderRadius: 12, padding: 16, marginBottom: 16,
  },
  sectionTitle: { fontSize: 18, fontWeight: "600", color: colors.text, marginBottom: 4 },
  description: { color: colors.muted, marginBottom: 12 },
  hint: { fontSize: 13, color: colors.muted, marginTop: 1 },
  stepperValue: { fontSize: 16, color: colors.text, minWidth: 64, textAlign: "center" },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60, paddingVertical: 8 },
  iconButton: { padding: 4 },
  dropdown: { marginTop: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: "hidden" },
  dropdownRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 12 },
  dropdownOption: { borderTopWidth: 1, borderColor: colors.border },
  segmented: {
    flexDirection: "row", borderWidth: 1, borderColor: colors.border,
    borderRadius: 8, overflow: "hidden", marginBottom: 8,
  },
  segment: { flex: 1, paddingVertical: 8, alignItems: "center" },
  segmentActive: { backgroundColor: colors.fill },
  button: {
    backgroundColor: colors.fill, borderRadius: 8,
    paddingVertical: 12, alignItems: "center", marginTop: 8,
  },
  buttonText: { color: "#fff", fontWeight: "600", fontSize: 16 },
}));