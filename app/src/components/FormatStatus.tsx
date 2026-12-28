import { Ionicons } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { needsAttention, reportUrl, useFormatStatus, type FormatStatus } from "../lib/studieFormat";
import { useAvailableUpdate } from "../lib/appUpdate";
import { askToUpdate, describeProgress, useUpdateProgress } from "./AppUpdate";
import { themed, useColors } from "./colors";
import { Button, Section, useUi } from "./ui";

/** Above the schedule, when Studie+ has changed so much that the alarm may be wrong. */
export function FormatWarning() {
  const { config } = useConfig();
  const status = useFormatStatus();
  return config.useLogin && needsAttention(status) ? <Warning status={status} /> : null;
}

function Warning({ status }: { status: FormatStatus }) {
  const colors = useColors();
  const styles = useStyles();
  const text = useText();
  const t = text.format;
  // An update is what solves it, so it is looked for more often than usual.
  const release = useAvailableUpdate(1);
  const progress = useUpdateProgress();
  const busy = describeProgress(progress, text.appUpdate);
  const failure = release && progress?.version === release.version ? progress.failure : null;
  return (
    <View style={styles.card}>
      <Ionicons name="warning" size={24} color={colors.warning} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{t.changed}</Text>
        <Text style={styles.text}>{status.state === "guessed" ? t.guessed : t.unreadable}</Text>
        {failure && <Text style={[styles.text, { color: colors.danger }]}>{text.appUpdate.failures[failure]}</Text>}
        <View style={styles.buttons}>
          {release && (
            <Link title={busy ?? text.appUpdate.update} onPress={() => askToUpdate(release, text)} disabled={busy !== null} />
          )}
          <Link title={t.report} onPress={() => void Linking.openURL(reportUrl(status))} />
        </View>
      </View>
    </View>
  );
}

function Link({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={8} style={styles.button}>
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

/** How well the app understands Studie+, in the settings. */
export function FormatSection() {
  const colors = useColors();
  const ui = useUi();
  const t = useText().format;
  const status = useFormatStatus();
  const bad = needsAttention(status);
  return (
    <Section title={t.title} description={t.text}>
      <Text style={[ui.label, bad && { color: colors.warning }]}>{t[status.state]}</Text>
      {status.state !== "expected" && (
        <>
          <Text style={{ color: colors.muted, marginTop: 8 }}>{t.reportText}</Text>
          <Button title={t.report} onPress={() => void Linking.openURL(reportUrl(status))} />
        </>
      )}
    </Section>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  card: {
    flexDirection: "row", gap: 10, paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  text: { fontSize: 13, color: colors.text, marginTop: 1 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  button: { borderWidth: 1, borderColor: colors.accent, borderRadius: 20, paddingHorizontal: 14, minHeight: 40, justifyContent: "center" },
  buttonText: { fontSize: 14, fontWeight: "600", color: colors.accent },
}));
