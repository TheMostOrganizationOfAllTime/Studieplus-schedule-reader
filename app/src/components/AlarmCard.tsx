import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { addDays, dateKey, dateToHhmm, parseIsoDate } from "../../../lib/times";
import { useConfig } from "../config/ConfigContext";
import { getConfig } from "../config/store";
import { errorText, useText } from "../i18n";
import { useEngineState } from "../hooks/useEngine";
import type { Texts } from "../i18n/en";
import { asksForReason, nextDay, registeredAbsence } from "../lib/absenceSettings";
import { takeBack, undoNotComing } from "../lib/notComing";
import { loadCurrent, subscribeSchedule } from "../lib/sync";
import { NotComingDialog } from "./NotComingDialog";
import { themed, useColors } from "./colors";

function dayName(date: string, t: Texts): string {
  const today = new Date();
  if (date === dateKey(today)) return t.today;
  if (date === dateKey(addDays(today, 1))) return t.tomorrow;
  const parsed = parseIsoDate(date);
  return parsed ? t.dayLabel(parsed) : date;
}

/** The "not coming" widget was tapped, and it needs the app for that. */
export interface SkipLink {
  date: string;
  undo: boolean;
}

/** Whether there is a schedule for this or next week. Without one, nobody knows if there is something to get up for. */
function useFetched(): boolean {
  const { config } = useConfig();
  const [fetched, setFetched] = useState(true);
  useEffect(() => {
    const look = () => void loadCurrent().then(({ updatedAt }) => setFetched(updatedAt !== null));
    look();
    return subscribeSchedule(look);
  }, [config.useLogin, config.username]);
  return fetched;
}

/** The next alarm, and the switch for not coming that day. The home screen widget does the same. */
export function AlarmCard(props: { link: SkipLink | null; onLinkUsed: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { config } = useConfig();
  const text = useText();
  const t = text.alarmCard;
  const { skipDate, nextWake } = useEngineState();
  const fetched = useFetched();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const off = skipDate !== null;
  const absence = registeredAbsence(config);
  const registered = absence?.date === skipDate ? absence : null;
  // Taking it back failed, or the alarm was turned on again without the app.
  const left = absence && !registered && !busy && (absence.removing || absence.date > dateKey(new Date())) ? absence : null;

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      Alert.alert(text.notComing.notRemovedTitle, errorText(e), [{ text: text.ok }]);
    } finally {
      setBusy(false);
    }
  };
  const press = () => {
    if (off) return void attempt(undoNotComing);
    if (asksForReason(config)) setAsking(nextDay(nextWake));
    else AlarmEngine?.setSkipping(true);
  };

  // Android can hand over the same link again much later, so it only counts while it still fits.
  useEffect(() => {
    if (!props.link) return;
    props.onLinkUsed();
    const { date, undo } = props.link;
    const state = AlarmEngine?.getState();
    if (!state) return;
    if (!undo) {
      if (state.skipDate === null && nextDay(state.nextWake) === date) setAsking(date);
    } else if (state.skipDate === date) {
      Alert.alert(
        text.notComing.undoTitle(dayName(date, text)),
        text.notComing.undoText(registeredAbsence(getConfig())?.name),
        [
          { text: text.cancel, style: "cancel" },
          { text: text.notComing.undoButton, onPress: () => void attempt(undoNotComing) },
        ],
      );
    }
  }, [props.link]); // eslint-disable-line react-hooks/exhaustive-deps

  let title: string;
  let detail: string;
  if (skipDate) {
    title = t.notComing(dayName(skipDate, text));
    detail = registered ? t.registered(registered.name) : t.notComingText;
  } else if (nextWake) {
    title = t.alarm(dayName(nextWake.date, text), dateToHhmm(new Date(nextWake.at)));
    detail = `${nextWake.title} · ${nextWake.text}`;
  } else {
    title = t.none;
    detail = !config.enabled ? t.turnedOff : fetched ? t.nothingToGetUpFor : t.notFetched;
  }

  return (
    <>
      <View style={[styles.card, off && { backgroundColor: colors.warningFill, borderColor: colors.warningFill }]}>
        <Ionicons
          name={off || !nextWake ? "notifications-off" : "alarm"}
          size={24}
          color={off ? "#fff" : colors.accent}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, off && { color: "#fff" }]}>{title}</Text>
          <Text style={[styles.text, off && { color: "#fff" }]} numberOfLines={2}>{detail}</Text>
        </View>
        {(off || nextWake || config.notComing.alwaysShow) && (
          <Pressable
            onPress={press}
            disabled={busy}
            accessibilityRole="switch"
            accessibilityState={{ checked: off, busy }}
            accessibilityLabel={t.button}
            style={[styles.button, off && { backgroundColor: "#fff", borderColor: "#fff" }, busy && { opacity: 0.5 }]}
          >
            <Text style={[styles.buttonText, off && { color: colors.warningFill }]}>{off ? t.undo : t.button}</Text>
          </Pressable>
        )}
      </View>
      {left && (
        <View style={styles.card}>
          <Ionicons name="document-text-outline" size={24} color={colors.warning} />
          <Text style={[styles.text, { flex: 1, color: colors.text }]}>{text.notComing.left(left.name, dayName(left.date, text))}</Text>
          <Pressable onPress={() => attempt(takeBack)} accessibilityRole="button" style={styles.button}>
            <Text style={styles.buttonText}>{text.notComing.remove}</Text>
          </Pressable>
        </View>
      )}
      {asking && <NotComingDialog date={asking} dayName={dayName(asking, text)} onClose={() => setAsking(null)} />}
    </>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  card: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9,
    backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border, minHeight: 62,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  text: { fontSize: 13, color: colors.muted },
  button: { borderWidth: 1, borderColor: colors.accent, borderRadius: 20, paddingHorizontal: 14, minHeight: 40, justifyContent: "center" },
  buttonText: { fontSize: 14, fontWeight: "600", color: colors.accent },
}));
