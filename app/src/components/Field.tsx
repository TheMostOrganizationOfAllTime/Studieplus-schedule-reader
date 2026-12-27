import { Fragment } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { themed } from "./colors";

/** A label with what it says below it. Nothing at all without a value. */
export function Field({ label, value, box }: { label: string; value: string; box?: string }) {
  const styles = useStyles();
  if (!value) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={box ? [styles.box, { borderLeftColor: box }] : undefined}>
        <Text selectable style={styles.value}><Linked text={value} /></Text>
      </View>
    </View>
  );
}

/** Makes the web addresses in a text tappable. */
function Linked({ text }: { text: string }) {
  const styles = useStyles();
  const parts = text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/);
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i % 2 ? (
        <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(part)}>{part}</Text>
      ) : (
        part
      )}
    </Fragment>
  ));
}

const useStyles = themed((colors) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: "600", color: colors.muted, marginBottom: 2 },
  value: { fontSize: 16, lineHeight: 23, color: colors.text },
  box: { borderLeftWidth: 4, paddingLeft: 10 },
  link: { color: colors.link, textDecorationLine: "underline" },
}));
