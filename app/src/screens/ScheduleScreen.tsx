import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import {
  addDays, dateKey, dateToHhmm, isoWeek, mondayOf, parseIsoDate, startOfDayOf,
} from "../../../lib/times";
import type { Day, Lesson } from "../../../lib/types";
import { attended, defaultDay, lessonKey } from "../../../lib/wake";
import { AlarmCard, type SkipLink } from "../components/AlarmCard";
import { DayGrid, GUTTER } from "../components/DayGrid";
import { FormatWarning } from "../components/FormatStatus";
import { Header } from "../components/Header";
import { LessonSheet } from "../components/LessonSheet";
import { PickerDialog } from "../components/PickerDialog";
import { themed, useColors } from "../components/colors";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import type { Texts } from "../i18n/en";
import { useEngineState, useReadiness } from "../hooks/useEngine";
import { useWeeks, type Weeks } from "../hooks/useWeeks";
import { askToSkip } from "../lib/skipping";
import { loadCurrent } from "../lib/sync";
import type { StoredWeek } from "../lib/updateSchedule";

const WEEKS_EACH_WAY = 80;

/** A lesson the user tapped in the widget. */
export interface LessonLink {
  key: string;
}

interface Props {
  link: LessonLink | null;
  skipLink: SkipLink | null;
  onSkipLinkUsed: () => void;
  onOpenSettings: (page?: "account") => void;
}

export function ScheduleScreen(props: Props) {
  const colors = useColors();
  const { config } = useConfig();
  const [start, setStart] = useState<Date | null>(null);
  // Decide which day to open on before drawing anything.
  useEffect(() => {
    loadCurrent()
      .then(({ days }) => defaultDay(days, config, new Date()))
      .catch(() => startOfDayOf(new Date()))
      .then(setStart);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!start) return <View style={{ flex: 1, backgroundColor: colors.card }} />;
  return <Schedule {...props} start={start} />;
}

const findDay = (week: StoredWeek | null | undefined, date: Date): Day | undefined =>
  week?.days.find((d) => dateKey(d.date) === dateKey(date));

function Schedule({ start, link, skipLink, onSkipLinkUsed, onOpenSettings }: Props & { start: Date }) {
  const colors = useColors();
  const styles = useStyles();
  const { config, update } = useConfig();
  const text = useText();
  const t = text.schedule;
  const { width } = useWindowDimensions();
  const { skipDate } = useEngineState();
  const { readiness } = useReadiness();
  const [day, setDay] = useState(start);
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const monday = mondayOf(day);
  const data = useWeeks(monday);
  const weekView = config.scheduleView === "week";

  // ── pages ──
  const list = useRef<FlatList<number>>(null);
  const step = weekView ? 7 : 1;
  const count = (WEEKS_EACH_WAY * 2 * 7) / step;
  const first = useMemo(() => addDays(mondayOf(new Date()), -WEEKS_EACH_WAY * 7), []);
  const pages = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);
  const indexOf = (d: Date) =>
    Math.min(count - 1, Math.max(0, Math.floor(daysBetween(first, d) / step)));
  const index = indexOf(day);
  const shown = useRef(index);

  const goTo = (date: Date) => {
    const target = indexOf(date);
    const near = Math.abs(target - shown.current) === 1;
    shown.current = target;
    setDay(date);
    list.current?.scrollToIndex({ index: target, animated: near });
  };

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(e.nativeEvent.contentOffset.x / width);
    if (page === shown.current) return;
    shown.current = page;
    const date = addDays(first, page * step);
    // Keep the weekday when swiping between weeks.
    setDay(weekView ? addDays(date, (day.getDay() + 6) % 7) : date);
  };

  // ── opened from the widget ──
  useEffect(() => {
    const date = link && parseIsoDate(link.key.slice(0, 10));
    if (!date) return;
    goTo(date);
    setOpen(link.key);
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps

  const openLesson = useMemo(() => {
    if (!open) return null;
    const date = parseIsoDate(open.slice(0, 10));
    const week = date && data.weeks[dateKey(mondayOf(date))];
    return week?.days.flatMap((d) => d.lessons).find((l) => lessonKey(l) === open) ?? null;
  }, [open, data.weeks]);

  const goHome = async () => {
    const { days } = await loadCurrent();
    goTo(defaultDay(days, config, new Date()));
  };
  const press = useCallback((l: Lesson) => setOpen(lessonKey(l)), []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.card }}>
      <Header
        title={t.title}
        actions={[
          { icon: "today-outline", label: t.goToNext, onPress: goHome },
          {
            icon: weekView ? "reader-outline" : "grid-outline",
            label: weekView ? t.showDay : t.showWeek,
            onPress: () => {
              // The list is remade with other pages, so it starts at the right one.
              shown.current = Math.floor(daysBetween(first, day) / (weekView ? 1 : 7));
              update({ scheduleView: weekView ? "day" : "week" });
            },
          },
          { icon: "settings-outline", label: text.settings.title, onPress: () => onOpenSettings() },
        ]}
      />
      {!(readiness.notifications && readiness.exactAlarms && readiness.fullScreen) && (
        <Pressable onPress={() => onOpenSettings()} style={styles.warning} accessibilityRole="button">
          <Ionicons name="warning" size={18} color="#fff" />
          <Text style={styles.warningText}>{t.permission}</Text>
        </Pressable>
      )}
      {config.useLogin && !config.utoken && (
        <Pressable onPress={() => onOpenSettings("account")} style={styles.warning} accessibilityRole="button">
          <Ionicons name="warning" size={18} color="#fff" />
          <Text style={styles.warningText}>{t.rejected(config.loginProblem ? text.loginFailure[config.loginProblem] : text.errors.notLoggedIn)}</Text>
        </Pressable>
      )}
      <FormatWarning />
      <AlarmCard link={skipLink} onLinkUsed={onSkipLinkUsed} />

      <View style={styles.weekBar}>
        <ArrowButton name="chevron-back" label={t.previousWeek} onPress={() => goTo(addDays(day, -7))} />
        <Pressable onPress={() => setPicking(true)} style={styles.weekLabel} accessibilityRole="button" accessibilityLabel={t.chooseDate}>
          <Text style={styles.weekText}>{t.week(isoWeek(monday), addDays(monday, 3).getFullYear())}</Text>
          <Ionicons name="calendar-outline" size={16} color={colors.accent} />
          {data.loading && <ActivityIndicator size="small" color={colors.accent} />}
        </Pressable>
        <ArrowButton name="chevron-forward" label={t.nextWeek} onPress={() => goTo(addDays(day, 7))} />
      </View>
      <WeekStrip monday={monday} day={day} week={data.weeks[dateKey(monday)]} inset={weekView} onPick={goTo} skipDate={skipDate} />

      <FlatList
        key={config.scheduleView}
        ref={list}
        data={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        keyExtractor={String}
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        onMomentumScrollEnd={settle}
        extraData={[data, config, skipDate]}
        renderItem={({ item }) => (
          <Page
            width={width}
            from={addDays(first, item * step)}
            weekView={weekView}
            data={data}
            skipDate={skipDate}
            onPress={press}
          />
        )}
      />

      <LessonSheet lesson={openLesson} onClose={() => setOpen(null)} />
      {picking && (
        <PickerDialog
          value={day}
          mode="date"
          onPick={(date) => {
            setPicking(false);
            goTo(startOfDayOf(date));
          }}
          onCancel={() => setPicking(false)}
        />
      )}
    </View>
  );
}

const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDayOf(to).getTime() - from.getTime()) / 86_400_000);

function ArrowButton(props: { name: "chevron-back" | "chevron-forward"; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={props.onPress} hitSlop={6} style={{ padding: 8 }} accessibilityRole="button" accessibilityLabel={props.label}>
      <Ionicons name={props.name} size={22} color={colors.accent} />
    </Pressable>
  );
}

function WeekStrip(props: {
  monday: Date; day: Date; week: StoredWeek | null | undefined; inset: boolean; skipDate: string | null;
  onPick: (d: Date) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { config } = useConfig();
  const t = useText();
  const today = dateKey(new Date());
  // The week view only has room for a weekend with lessons in it.
  const count = props.inset ? visibleDays(props.week) : 7;
  return (
    <View style={[styles.strip, props.inset && { paddingLeft: GUTTER }]}>
      {Array.from({ length: count }, (_, i) => {
        const date = addDays(props.monday, i);
        const key = dateKey(date);
        const selected = key === dateKey(props.day);
        const day = findDay(props.week, date);
        const lessons = day ? attended(day, config) : [];
        return (
          <Pressable
            key={key}
            onPress={() => props.onPick(date)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t.dayLabel(date)}
            style={[styles.stripDay, selected && { backgroundColor: colors.selected }]}
          >
            <Text style={[styles.stripName, selected && styles.stripSelected]}>{t.weekdaysShort[date.getDay()]}</Text>
            <Text style={[styles.stripDate, selected && styles.stripSelected, key === today && styles.stripToday]}>
              {date.getDate()}/{date.getMonth() + 1}
            </Text>
            <View style={[styles.dot, lessons.length > 0 && props.skipDate !== key && { backgroundColor: selected ? colors.onSelected : colors.accent }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const visibleDays = (week: StoredWeek | null | undefined): number => {
  const busy = (n: number) => (week?.days ?? []).some((d) => d.date.getDay() === n && d.lessons.length > 0);
  return busy(0) ? 7 : busy(6) ? 6 : 5;
};

function Page(props: {
  width: number; from: Date; weekView: boolean; data: Weeks; skipDate: string | null; onPress: (l: Lesson) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { config } = useConfig();
  const text = useText();
  const t = text.schedule;
  const { from, weekView, data } = props;
  const week = data.weeks[dateKey(mondayOf(from))];
  const dates = weekView ? Array.from({ length: visibleDays(week) }, (_, i) => addDays(from, i)) : [from];
  const days = dates.map((date) => findDay(week, date));
  const known = days.some((d) => d !== undefined);
  const empty = known && days.every((d) => !d || d.lessons.length === 0);

  let message: string | null = null;
  if (week === undefined) message = "";
  else if (!known) message = missingText(from, weekView, config.useLogin, config.keepHistory, data, t);
  else if (empty) message = weekView ? t.noLessonsWeek : t.noLessons;

  return (
    <ScrollView
      style={{ width: props.width }}
      contentContainerStyle={{ flexGrow: 1 }}
      nestedScrollEnabled
      refreshControl={<RefreshControl refreshing={false} onRefresh={data.refresh} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
    >
      {data.error && known && <Text style={styles.error}>{t.couldntUpdate(data.error)}</Text>}
      {message !== null ? (
        <View style={styles.message}>
          {empty && <Ionicons name="cafe-outline" size={40} color={colors.selected} />}
          <Text style={styles.messageText}>{message}</Text>
        </View>
      ) : (
        <DayGrid
          days={dates.map((date, i) => days[i] ?? { date, lessons: [] })}
          config={config}
          skipDate={props.skipDate}
          compact={weekView}
          onPress={props.onPress}
          onLongPress={askToSkip}
        />
      )}
      {week && known && (
        <Text style={styles.footer}>
          {empty ? "" : `${t.hint}\n`}
          {t.updated(text.dayLabel(week.updatedAt), dateToHhmm(week.updatedAt))}
        </Text>
      )}
    </ScrollView>
  );
}

/** Why there is nothing to show for a day that isn't stored. */
function missingText(
  from: Date, weekView: boolean, useLogin: boolean, keepHistory: boolean, data: Weeks, t: Texts["schedule"],
): string {
  if (data.loading) return t.fetching;
  if (data.error) return t.couldntGet(data.error);
  if (useLogin) return t.fetching;
  const past = addDays(from, weekView ? 7 : 1) <= new Date();
  if (!past) return t.noMore;
  return keepHistory ? t.notSaved : t.pastNotSaved;
}

const useStyles = themed((colors) => StyleSheet.create({
  warning: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: colors.warningFill, padding: 12 },
  warningText: { color: "#fff", fontWeight: "600", flex: 1 },
  weekBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, backgroundColor: colors.card },
  weekLabel: { flex: 1, flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center", minHeight: 40 },
  weekText: { fontSize: 15, fontWeight: "600", color: colors.accent },
  strip: { flexDirection: "row", backgroundColor: colors.gutter, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.gutterLine },
  stripDay: { flex: 1, alignItems: "center", paddingTop: 5, paddingBottom: 6 },
  stripName: { fontSize: 12, color: colors.muted },
  stripDate: { fontSize: 14, color: colors.text },
  stripToday: { fontWeight: "800" },
  stripSelected: { color: colors.onSelected, fontWeight: "700" },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  message: { flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 },
  messageText: { fontSize: 16, lineHeight: 23, color: colors.muted, textAlign: "center" },
  footer: { textAlign: "center", color: colors.muted, fontSize: 12, lineHeight: 18, padding: 14 },
  error: { backgroundColor: colors.errorBg, color: colors.errorText, padding: 10, fontSize: 13 },
}));
