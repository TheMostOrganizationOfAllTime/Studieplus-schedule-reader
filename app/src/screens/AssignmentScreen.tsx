import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { HOST } from "../../../lib/apiCore";
import { canChange, type Assignment } from "../../../lib/assignments";
import { dateToHhmm, daysUntil } from "../../../lib/times";
import type { Config as LibConfig } from "../../../lib/types";
import { AssignmentFiles } from "../components/AssignmentFiles";
import { AssignmentGroup } from "../components/AssignmentGroup";
import { Field } from "../components/Field";
import { Header } from "../components/Header";
import { RichText } from "../components/RichText";
import { themed, useColors } from "../components/colors";
import { LinkRow, Section } from "../components/ui";
import { errorText, useText } from "../i18n";
import { change, loadDetails, type Details } from "../lib/assignments";

/** For the parts of the screen that do something in Studie+. */
export interface AssignmentActions {
  busy: boolean;
  /** Shows that something is going on, and the error if it fails. */
  attempt: (work: () => Promise<unknown>) => Promise<void>;
  /** The same for a change in Studie+, and shows how things are afterwards. */
  act: (work: (cfg: LibConfig) => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}

interface Props {
  /** What the overview knows, to show until the rest is there. */
  listed: Assignment;
  onLoaded: (a: Assignment) => void;
  onClose: () => void;
}

export function AssignmentScreen({ listed, onLoaded, onClose }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const text = useText();
  const t = text.assignments;
  const [details, setDetails] = useState<Details | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const a = details?.assignment ?? listed;
  const { id } = listed;

  const load = useCallback(async () => {
    const loaded = await loadDetails(id);
    setDetails(loaded);
    onLoaded(loaded.assignment);
  }, [id, onLoaded]);

  const attempt = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const act: AssignmentActions["act"] = (work) =>
    attempt(async () => {
      try {
        await change(work);
      } catch (e) {
        // It can have been refused because something changed in the meantime, so show that too.
        await load().catch(() => {});
        throw e;
      }
      await load();
    });

  const actions: AssignmentActions = { busy, attempt, act, reload: load };

  useEffect(() => void attempt(load), [attempt, load]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const moment = (d: Date | null) => (d ? `${text.dayLabel(d)} ${dateToHhmm(d)}` : "");
  const changeable = canChange(a);

  return (
    <View style={{ flex: 1 }}>
      <Header title={t.assignment} onBack={onClose} />
      {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: 16 }}
        // Also counts for the dialogs opened from here: otherwise the first tap only closes the keyboard.
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => attempt(load)} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
      >
        <Section title={a.title || t.assignment} description={[a.subject, a.className].filter(Boolean).join(" · ")}>
          <Field
            label={t.deadline}
            value={
              a.deadline
                ? moment(a.deadline) + (a.status === "open" ? ` (${t.due(daysUntil(a.deadline))})` : "")
                : t.noDeadline
            }
          />
          <Field label={t.closesAt} value={moment(a.closesAt)} />
          <Field label={t.statusLabel} value={t.status[a.status]} />
          <Field label={t.handedInAt} value={moment(a.handedInAt)} />
          <Field label={t.teacher} value={a.teacher} />
          <Field label={t.unit} value={a.unit} />
          <Field label={t.studentTime} value={a.studentTime > 0 ? t.hours(String(a.studentTime)) : ""} />
          <Field label={t.evaluationLabel} value={a.evaluation === "none" ? "" : t.evaluation[a.evaluation]} />
        </Section>

        {a.feedback && (
          <Section title={t.status[a.status]} description={[a.feedback.by, moment(a.feedback.at)].filter(Boolean).join(", ")}>
            <Field label={t.grade} value={a.feedback.grade} />
            <Field label={t.comment} value={a.feedback.comment} />
          </Section>
        )}

        <Section title={t.description}>
          {a.description ? <RichText html={a.description} /> : <Text style={styles.muted}>{t.noDescription}</Text>}
        </Section>

        {details && (
          <>
            <AssignmentFiles details={details} kind="corrected" actions={actions} />
            <AssignmentFiles details={details} kind="task" actions={actions} />
            {details.group && <AssignmentGroup assignment={a} group={details.group} actions={actions} />}
            <AssignmentFiles details={details} kind="own" actions={actions} />
          </>
        )}

        <Section
          title={changeable ? t.handInTitle : t.openStudie}
          description={changeable ? t.handInText : undefined}
        >
          <LinkRow
            icon="open-outline"
            label={t.openStudie}
            onPress={() => void Linking.openURL(`${HOST}/opgave/#aflevering:${a.id}`)}
          />
        </Section>
      </ScrollView>
      {busy && (
        <View style={styles.busy} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
    </View>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  error: { backgroundColor: colors.errorBg, color: colors.errorText, padding: 12, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 15 },
  busy: {
    position: "absolute", bottom: 20, alignSelf: "center", backgroundColor: colors.card, borderRadius: 24, padding: 10,
    elevation: 4, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
  },
}));
