import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import type { Assignment, Status } from "../../../lib/assignments";
import { dateToHhmm, daysUntil } from "../../../lib/times";
import { Header } from "../components/Header";
import { themed, useColors } from "../components/colors";
import { Dropdown, Segmented } from "../components/ui";
import { useAssignments } from "../hooks/useAssignments";
import { useText } from "../i18n";
import { AssignmentScreen } from "./AssignmentScreen";

type Filter = "toDo" | "handedIn" | "evaluated";

/** A rejected assignment has also been looked at by the teacher. */
const filterOf: Record<Status, Filter> = {
  open: "toDo",
  handedIn: "handedIn",
  evaluated: "evaluated",
  rejected: "evaluated",
  rejectedEvaluated: "evaluated",
};

const ALL = "";

/** An assignment to open. A new object opens it again. */
export interface AssignmentLink {
  id: number;
}

interface Props {
  link: AssignmentLink | null;
  onOpenSettings: () => void;
  /** The tabs, which are only below the overview. */
  tabs: ReactNode;
}

export function AssignmentsScreen({ link, onOpenSettings, tabs }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const text = useText();
  const t = text.assignments;
  const { stored, loading, error, refresh, replace } = useAssignments();
  const [filter, setFilter] = useState<Filter>("toDo");
  const [subject, setSubject] = useState(ALL);
  const [chosenYear, setYear] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    if (link) setOpenId(link.id);
  }, [link]);

  const all = useMemo(() => stored?.assignments ?? [], [stored]);
  const years = useMemo(() => [...new Set(all.map(schoolYear))].sort().reverse(), [all]);
  // A new school year can start without any assignments in it.
  const now = schoolYearOf(new Date());
  const year = chosenYear ?? (years.includes(now) ? now : (years.find((y) => y < now) ?? ALL));
  const inYear = useMemo(() => all.filter((a) => year === ALL || schoolYear(a) === year), [all, year]);
  const subjects = useMemo(() => [...new Set(inYear.map((a) => a.subject).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [inYear]);
  const chosen = useMemo(
    () => (subjects.includes(subject) ? inYear.filter((a) => a.subject === subject) : inYear),
    [inYear, subjects, subject],
  );

  const sections = useMemo(() => {
    const shown = chosen.filter((a) => filterOf[a.status] === filter);
    const time = (a: Assignment) => a.deadline?.getTime() ?? Infinity;
    const newestFirst = (a: Assignment, b: Assignment) => (time(b) === time(a) ? 0 : time(b) - time(a));
    if (filter !== "toDo") return [{ title: "", data: shown.sort(newestFirst) }].filter((s) => s.data.length > 0);
    const current = Date.now();
    return [
      { title: t.upcoming, data: shown.filter((a) => time(a) >= current).sort((a, b) => -newestFirst(a, b)) },
      { title: t.overdue, data: shown.filter((a) => time(a) < current).sort(newestFirst) },
    ].filter((s) => s.data.length > 0);
  }, [chosen, filter, t]);

  const label = (f: Filter) => {
    const count = chosen.filter((a) => filterOf[a.status] === f).length;
    return stored ? `${t[f]} (${count})` : t[f];
  };
  const open = all.find((a) => a.id === openId);

  return (
    <View style={{ flex: 1 }}>
      {/* Stays there behind an open assignment, so it is still scrolled to the same place afterwards. */}
      <View style={{ flex: 1, display: open ? "none" : "flex" }}>
        <Header
          title={t.title}
          actions={[{ icon: "settings-outline", label: text.settings.title, onPress: onOpenSettings }]}
        />
        <View style={styles.filters}>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={(["toDo", "handedIn", "evaluated"] as const).map((value) => ({ value, label: label(value) }))}
          />
          {all.length > 0 && (
            <View style={styles.choosers}>
              <View style={{ flex: 1 }}>
                <Dropdown
                  icon="book-outline"
                  label={t.subject}
                  value={subjects.includes(subject) ? subject : ALL}
                  onChange={setSubject}
                  options={[{ value: ALL, label: t.allSubjects }, ...subjects.map((s) => ({ value: s, label: s }))]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Dropdown
                  icon="calendar-outline"
                  label={t.schoolYear}
                  value={year}
                  onChange={setYear}
                  options={[...years.map((y) => ({ value: y, label: y })), { value: ALL, label: t.allYears }]}
                />
              </View>
            </View>
          )}
        </View>
        <SectionList
          sections={sections}
          keyExtractor={(a) => String(a.id)}
          style={{ flex: 1, backgroundColor: colors.bg }}
          contentContainerStyle={{ flexGrow: 1, padding: 12 }}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
          ListHeaderComponent={
            stored && error ? <Text style={styles.error}>{t.couldntUpdate(error)}</Text> : undefined
          }
          renderSectionHeader={({ section }) =>
            section.title ? <Text style={styles.sectionTitle}>{section.title}</Text> : null
          }
          renderItem={({ item }) => <AssignmentRow assignment={item} onPress={() => setOpenId(item.id)} />}
          ListEmptyComponent={
            <View style={styles.message}>
              {stored && (
                <Ionicons name={filter === "toDo" ? "cafe-outline" : "document-outline"} size={40} color={colors.selected} />
              )}
              <Text style={styles.messageText}>
                {stored ? (filter === "toDo" ? t.noneToDo : t.none) : error ? t.couldntGet(error) : t.fetching}
              </Text>
            </View>
          }
          ListFooterComponent={
            <View style={styles.footer}>
              {loading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                stored && (
                  <Text style={styles.footerText}>
                    {t.updated(text.dayLabel(stored.updatedAt), dateToHhmm(stored.updatedAt))}
                  </Text>
                )
              )}
            </View>
          }
        />
        {tabs}
      </View>
      {open && <AssignmentScreen key={open.id} listed={open} onLoaded={replace} onClose={() => setOpenId(null)} />}
    </View>
  );
}

/** "2026/27". The school year starts in August. */
function schoolYearOf(date: Date): string {
  const start = date.getFullYear() - (date.getMonth() < 7 ? 1 : 0);
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}
const schoolYear = (a: Assignment): string => schoolYearOf(a.deadline ?? new Date());

function AssignmentRow({ assignment: a, onPress }: { assignment: Assignment; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const text = useText();
  const t = text.assignments;
  const days = a.deadline && daysUntil(a.deadline);
  const urgent = a.status === "open" && days !== null && days <= 1;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" android_ripple={{ color: colors.border }} style={styles.row}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.title} numberOfLines={2}>{a.title || t.assignment}</Text>
        <Text style={styles.subject} numberOfLines={1}>{[a.subject, a.className].filter(Boolean).join(" · ")}</Text>
        <Text style={styles.deadline}>
          {a.deadline ? `${text.dayLabel(a.deadline)} ${dateToHhmm(a.deadline)}` : t.noDeadline}
          {a.status === "open" && days !== null && (
            <Text style={urgent && styles.urgent}>{` · ${t.due(days)}`}</Text>
          )}
          {a.status.startsWith("rejected") && <Text style={styles.urgent}>{` · ${t.status.rejected}`}</Text>}
        </Text>
      </View>
      <View style={styles.side}>
        {a.studentTime > 0 && (
          <View style={styles.time} accessible accessibilityLabel={`${t.studentTime}: ${t.hours(String(a.studentTime))}`}>
            <Ionicons name="time-outline" size={16} color={colors.muted} />
            <Text style={styles.timeText}>{t.hours(String(a.studentTime))}</Text>
          </View>
        )}
        {a.isGroup && <Ionicons name="people-outline" size={20} color={colors.muted} accessibilityLabel={t.group} />}
      </View>
      {!!a.feedback?.grade && <Text style={styles.grade}>{a.feedback.grade}</Text>}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  filters: { backgroundColor: colors.card, padding: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: colors.border },
  choosers: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  sectionTitle: { fontSize: 14, fontWeight: "700", color: colors.muted, marginTop: 6, marginBottom: 8, marginLeft: 4 },
  row: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card,
    borderRadius: 12, padding: 14, marginBottom: 8, overflow: "hidden",
  },
  title: { fontSize: 16, fontWeight: "600", color: colors.text },
  subject: { fontSize: 14, color: colors.muted },
  deadline: { fontSize: 14, color: colors.text },
  side: { alignItems: "flex-end", gap: 6 },
  time: { flexDirection: "row", alignItems: "center", gap: 3 },
  timeText: { fontSize: 14, color: colors.text },
  urgent: { color: colors.danger, fontWeight: "600" },
  grade: {
    fontSize: 16, fontWeight: "700", color: colors.accent, backgroundColor: colors.gutter,
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden", maxWidth: 110,
  },
  message: { flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 },
  messageText: { fontSize: 16, lineHeight: 23, color: colors.muted, textAlign: "center" },
  footer: { padding: 12, alignItems: "center" },
  footerText: { fontSize: 12, color: colors.muted, textAlign: "center" },
  error: { backgroundColor: colors.errorBg, color: colors.errorText, padding: 10, borderRadius: 8, marginBottom: 10, fontSize: 13 },
}));
