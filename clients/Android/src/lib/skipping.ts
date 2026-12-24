import { Alert } from "react-native";
import type { Lesson } from "../../../../lib/types";
import { ignoreReason, lessonKey } from "../../../../lib/wake";
import { text } from "../i18n";
import { getConfig, updateConfig } from "../config/store";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Every lesson with this name is ignored because of the user's own list. */
export const isSubjectIgnored = (l: Lesson): boolean =>
  getConfig().ignored.subjects.some((s) => same(s, l.title) || same(s, l.subject));

export function setLessonSkipped(l: Lesson, skipped: boolean): void {
  const others = getConfig().skippedLessons.filter((k) => k !== lessonKey(l));
  updateConfig({ skippedLessons: skipped ? [...others, lessonKey(l)] : others });
}

export function setSubjectIgnored(l: Lesson, ignored: boolean): void {
  const config = getConfig();
  const others = config.ignored.subjects.filter((s) => !same(s, l.title) && !same(s, l.subject));
  updateConfig({
    ignored: { ...config.ignored, subjects: ignored ? [...others, l.title] : others },
  });
}

/** Asks before anything is skipped or brought back. */
export function askToSkip(l: Lesson): void {
  const t = text().skipping;
  const name = l.title || t.thisLesson;
  const reason = ignoreReason(l, getConfig());
  const cancel = { text: text().cancel, style: "cancel" as const };
  if (reason === "skip") {
    Alert.alert(t.backTitle(name), t.backText, [
      cancel,
      { text: t.backButton, onPress: () => setLessonSkipped(l, false) },
    ]);
  } else if (isSubjectIgnored(l)) {
    Alert.alert(t.stopTitle(name), t.stopText(name), [
      cancel,
      { text: t.stopButton, onPress: () => setSubjectIgnored(l, false) },
    ]);
  } else if (reason === "rule") {
    Alert.alert(t.ruleTitle(name), t.ruleText, [{ text: text().ok }]);
  } else {
    Alert.alert(
      t.skipTitle(name),
      t.skipText,
      [
        cancel,
        ...(l.title ? [{ text: t.every(l.title), onPress: () => setSubjectIgnored(l, true) }] : []),
        { text: t.onlyThis, onPress: () => setLessonSkipped(l, true) },
      ],
      { cancelable: true },
    );
  }
}
