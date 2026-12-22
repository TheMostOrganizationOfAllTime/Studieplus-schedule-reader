import { Alert } from "react-native";
import type { Lesson } from "../../../../lib/types";
import { ignoreReason, lessonKey } from "../../../../lib/wake";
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
  const name = l.title || "this lesson";
  const reason = ignoreReason(l, getConfig());
  const cancel = { text: "Cancel", style: "cancel" as const };
  if (reason === "skip") {
    Alert.alert(`Go to ${name} after all?`, "The lesson counts again when your alarm is set.", [
      cancel,
      { text: "Don't skip it", onPress: () => setLessonSkipped(l, false) },
    ]);
  } else if (isSubjectIgnored(l)) {
    Alert.alert(`Stop ignoring ${name}?`, `You are ignoring every ${name} lesson.`, [
      cancel,
      { text: "Stop ignoring", onPress: () => setSubjectIgnored(l, false) },
    ]);
  } else if (reason === "rule") {
    Alert.alert(
      `${name} is already ignored`,
      "Its room or teacher is on your list under Settings, Ignored lessons.",
    );
  } else {
    Alert.alert(
      `Skip ${name}?`,
      "The alarm will act as if a skipped lesson isn't there.",
      [
        cancel,
        ...(l.title ? [{ text: `Every ${l.title}`, onPress: () => setSubjectIgnored(l, true) }] : []),
        { text: "Only this one", onPress: () => setLessonSkipped(l, true) },
      ],
      { cancelable: true },
    );
  }
}
