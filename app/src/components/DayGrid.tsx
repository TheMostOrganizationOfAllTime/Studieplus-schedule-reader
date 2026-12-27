// The schedule itself, laid out like the one on Studie+: hours down the side, one column per day.

import { Ionicons } from "@expo/vector-icons";
import { memo, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { dateKey, dateToHhmm, pad2 } from "../../../lib/times";
import type { Day, Lesson } from "../../../lib/types";
import { ignoreReason, lessonKey, placeLessons } from "../../../lib/wake";
import { useText } from "../i18n";
import { lessonKind } from "../lib/sync";
import type { Config } from "../types";
import { themed, useColors } from "./colors";

const HOUR = 72;
export const GUTTER = 48;

interface Props {
  days: Day[];
  config: Config;
  /** The day the user isn't coming, if any. */
  skipDate: string | null;
  /** Narrow columns: less text per lesson. */
  compact: boolean;
  onPress: (l: Lesson) => void;
  onLongPress: (l: Lesson) => void;
}

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

export const DayGrid = memo(function DayGrid({ days, config, skipDate, compact, onPress, onLongPress }: Props) {
  const styles = useStyles();
  const lessons = days.flatMap((d) => d.lessons);
  const from = Math.min(8, ...lessons.map((l) => l.start.getHours()));
  const to = Math.max(16, ...lessons.map((l) => Math.ceil(minutesOf(l.end) / 60)));
  const top = (d: Date) => ((minutesOf(d) - from * 60) / 60) * HOUR;

  return (
    <View style={{ flexDirection: "row", height: (to - from) * HOUR }}>
      <View style={styles.gutter}>
        {Array.from({ length: to - from }, (_, i) => (
          <View key={i} style={styles.gutterHour}>
            <Text style={styles.gutterText}>{pad2(from + i)}:00</Text>
          </View>
        ))}
      </View>
      <View style={{ flex: 1 }}>
        {Array.from({ length: to - from }, (_, i) => (
          <View key={i} style={styles.hour}>
            <View style={styles.halfHour} />
          </View>
        ))}
        <View style={[StyleSheet.absoluteFill, { flexDirection: "row" }]}>
          {days.map((day) => (
            <View key={dateKey(day.date)} style={[{ flex: 1 }, days.length > 1 && styles.column]}>
              <NowLine date={day.date} top={top} />
              {placeLessons(day.lessons).map(({ lesson, lane, lanes }) => (
                <View
                  key={`${lessonKey(lesson)}/${lane}`}
                  style={{
                    position: "absolute",
                    top: top(lesson.start),
                    height: Math.max(20, top(lesson.end) - top(lesson.start)),
                    left: `${(lane / lanes) * 100}%`,
                    width: `${100 / lanes}%`,
                    padding: 1,
                  }}
                >
                  <LessonBlock
                    lesson={lesson}
                    ignored={ignoreReason(lesson, config)}
                    notComing={skipDate === dateKey(day.date)}
                    compact={compact || lanes > 2}
                    onPress={onPress}
                    onLongPress={onLongPress}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
});

function LessonBlock(props: {
  lesson: Lesson;
  ignored: ReturnType<typeof ignoreReason>;
  notComing: boolean;
  compact: boolean;
  onPress: (l: Lesson) => void;
  onLongPress: (l: Lesson) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { lesson: l, ignored, notComing, compact } = props;
  const t = useText().schedule;
  const off = ignored !== null || notComing;
  const status = ignored === "skip" ? t.skipped : ignored === "rule" ? t.ignored : notComing ? t.notComing : null;
  const minutes = minutesOf(l.end) - minutesOf(l.start);
  const time = `${dateToHhmm(l.start)}-${dateToHhmm(l.end)}`;
  const text = [styles.text, off && styles.textOff];
  return (
    <Pressable
      onPress={() => props.onPress(l)}
      onLongPress={() => props.onLongPress(l)}
      accessibilityRole="button"
      accessibilityLabel={[l.title, time, l.rooms.join(" "), status].filter(Boolean).join(", ")}
      accessibilityHint={t.lessonHint}
      style={({ pressed }) => [
        styles.block,
        { backgroundColor: colors.lesson[lessonKind(l)] },
        compact && { paddingHorizontal: 3 },
        off && styles.blockOff,
        pressed && styles.blockPressed,
      ]}
    >
      {minutes >= 30 && (
        <View style={styles.line}>
          <Text style={[text, styles.time, compact && { fontSize: 9.5 }]} numberOfLines={1}>
            {compact ? dateToHhmm(l.start) : time}
          </Text>
          {!compact && status && <Text style={styles.status}>{status}</Text>}
        </View>
      )}
      <View style={styles.line}>
        <Text
          style={[text, styles.title, compact && { fontSize: 11 }, off && styles.struck]}
          numberOfLines={compact ? 2 : 1}
        >
          {l.title || "?"}
        </Text>
        {!compact && (l.homework || l.note) !== "" && <Ionicons name="document-text" size={14} color={colors.lessonIcon} />}
        {!compact && l.remark !== "" && <Ionicons name="information-circle" size={15} color={colors.lessonIcon} />}
      </View>
      {minutes >= 45 && (
        <View style={styles.line}>
          {!compact && <Text style={[text, styles.teacher]} numberOfLines={1}>{l.teachers.join(", ")}</Text>}
          <Text style={[text, compact && { fontSize: 10 }]} numberOfLines={1}>{l.rooms.join(", ")}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** The red line at the current time, like on Studie+, but behind the lessons: across a name it would look crossed out. */
function NowLine({ date, top }: { date: Date; top: (d: Date) => number }) {
  const styles = useStyles();
  const [now, setNow] = useState(() => new Date());
  const isToday = dateKey(date) === dateKey(now);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  if (!isToday || top(now) < 0) return null;
  return (
    <View pointerEvents="none" style={[styles.now, { top: top(now) }]}>
      <View style={styles.nowDot} />
    </View>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  gutter: { width: GUTTER, backgroundColor: colors.gutter, borderRightWidth: 1, borderColor: colors.gutterLine },
  gutterHour: { height: HOUR, borderTopWidth: 1, borderColor: colors.gutterLine },
  gutterText: { fontSize: 12, color: colors.muted, textAlign: "right", paddingRight: 5, paddingTop: 1 },
  hour: { height: HOUR, borderTopWidth: 1, borderColor: colors.gridLine },
  halfHour: {
    position: "absolute", left: 0, right: 0, top: HOUR / 2 - 1,
    borderTopWidth: 1, borderStyle: "dotted", borderColor: colors.gridLine,
  },
  column: { borderRightWidth: 1, borderColor: colors.gridLine },
  block: {
    flex: 1, borderRadius: 2, paddingHorizontal: 8, paddingVertical: 4, overflow: "hidden",
    borderWidth: 1, borderColor: "transparent", gap: 1,
  },
  blockOff: { opacity: 0.45, borderStyle: "dashed", borderColor: colors.lessonOffBorder },
  blockPressed: { borderColor: colors.outline, borderWidth: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { fontSize: 13, color: colors.lessonText },
  textOff: { color: colors.lessonTextOff },
  time: { fontSize: 11, fontWeight: "700", flex: 1 },
  status: { fontSize: 11, fontWeight: "700", color: colors.lessonTextOff },
  title: { fontSize: 15, fontWeight: "700", flex: 1 },
  struck: { textDecorationLine: "line-through" },
  teacher: { flex: 1 },
  now: { position: "absolute", left: 0, right: 0, height: 2, backgroundColor: colors.now },
  nowDot: { position: "absolute", left: -5, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.now },
}));
