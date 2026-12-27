import { useMemo } from "react";
import { Linking, StyleSheet, Text } from "react-native";
import { richText } from "../../../lib/richText";
import { themed } from "./colors";

/** A text a teacher wrote in Studie+, with its links and bold words. */
export function RichText({ html }: { html: string }) {
  const styles = useStyles();
  const spans = useMemo(() => richText(html), [html]);
  return (
    <Text selectable style={styles.text}>
      {spans.map((s, i) => (
        <Text
          key={i}
          style={[s.bold && styles.bold, s.href !== undefined && styles.link]}
          accessibilityRole={s.href ? "link" : undefined}
          onPress={s.href ? () => void Linking.openURL(s.href!) : undefined}
        >
          {s.text}
        </Text>
      ))}
    </Text>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  text: { fontSize: 16, lineHeight: 23, color: colors.text },
  bold: { fontWeight: "700" },
  link: { color: colors.link, textDecorationLine: "underline" },
}));
