import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dateToHhmm } from "../../../../lib/times";
import type { Lesson } from "../../../../lib/types";
import { ignoreReason } from "../../../../lib/wake";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { askToSkip } from "../lib/skipping";
import { lessonKind } from "../lib/sync";
import { Ionicons } from "@expo/vector-icons";
import { Field } from "./Field";
import { Button, colors, lessonColors } from "./ui";

/** Everything Studie+ knows about one lesson. */
export function LessonSheet({ lesson: l, onClose }: { lesson: Lesson | null; onClose: () => void }) {
  const { config } = useConfig();
  const t = useText();
  const insets = useSafeAreaInsets();
  if (!l) return null;
  const reason = ignoreReason(l, config);

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t.close} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerText} numberOfLines={2}>{l.title || t.lesson.lesson}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t.close}>
              <Ionicons name="close" size={26} color="#fff" />
            </Pressable>
          </View>
          <View style={{ height: 6, backgroundColor: lessonColors[lessonKind(l)] }} />
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 16 }}>
            {reason && (
              <Text style={styles.ignored}>
                {reason === "skip" ? t.lesson.skipping : t.lesson.ignored}
              </Text>
            )}
            <Field
              label={l.index ? t.lesson.number(l.index) : t.lesson.time}
              value={`${t.dayLabel(l.start)}, ${dateToHhmm(l.start)} - ${dateToHhmm(l.end)}`}
            />
            <Field label={l.rooms.length > 1 ? t.lesson.rooms : t.lesson.room} value={l.rooms.join(", ")} />
            <Field label={l.teachers.length > 1 ? t.lesson.teachers : t.lesson.teacher} value={l.teachers.join(", ")} />
            <Field label={t.lesson.class} value={l.classes.join(", ")} />
            <Field label={t.lesson.remark} value={l.remark} />
            <Field label={t.lesson.homework} value={l.homework} box={lessonColors.homework} />
            <Field label={t.lesson.note} value={l.note} box={lessonColors.note} />
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
            {l.end > new Date() && (
              <Button title={reason ? t.lesson.dontSkip : t.lesson.skip} onPress={() => askToSkip(l)} />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { maxHeight: "85%", backgroundColor: "#fff", borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, backgroundColor: colors.accent },
  headerText: { flex: 1, color: "#fff", fontSize: 19, fontWeight: "700" },
  ignored: { backgroundColor: colors.gutter, color: colors.text, padding: 10, borderRadius: 8, marginBottom: 14 },
  footer: { paddingHorizontal: 16, borderTopWidth: 1, borderColor: colors.border },
});
