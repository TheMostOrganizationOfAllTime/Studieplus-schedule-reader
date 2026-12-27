import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { AbsenceDay, AbsenceReason } from "../../../lib/absence";
import { AlarmEngine } from "../../modules/alarm-engine";
import { errorText, useText } from "../i18n";
import { loadAbsenceDay, register } from "../lib/notComing";
import { Dialog } from "./Dialog";
import { themed, useColors } from "./colors";
import { useUi, type IconName } from "./ui";

/** Asks which reason for absence to register in Studie+, if any, and turns the alarm off. */
export function NotComingDialog(props: { date: string; dayName: string; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const text = useText();
  const t = text.notComing;
  const [day, setDay] = useState<AbsenceDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The one that was chosen. The alarm is off from then on. */
  const [chosen, setChosen] = useState<AbsenceReason | null>(null);

  const load = useCallback(() => {
    setError(null);
    loadAbsenceDay(props.date).then(setDay, (e) => setError(errorText(e)));
  }, [props.date]);
  useEffect(load, [load]);

  const choose = async (reason: AbsenceReason) => {
    setError(null);
    setChosen(reason);
    AlarmEngine?.setSkipping(true);
    try {
      await register(props.date, reason);
      props.onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const onlyAlarm = () => {
    AlarmEngine?.setSkipping(true);
    props.onClose();
  };

  if (chosen) {
    return (
      <Dialog
        title={error ? t.failedTitle : t.registering}
        cancel={text.close}
        confirm={t.tryAgain}
        busy={!error}
        onConfirm={() => choose(chosen)}
        onCancel={props.onClose}
      >
        {error ? (
          <Text style={ui.label}>{t.failedText(chosen.name, error)}</Text>
        ) : (
          <ActivityIndicator color={colors.accent} style={styles.loading} />
        )}
      </Dialog>
    );
  }

  const already = day?.registered[0];
  return (
    <Dialog title={text.alarmCard.notComing(props.dayName)} onCancel={props.onClose}>
      <Text style={styles.text}>{already ? t.already(already.name) : t.choose}</Text>
      {error ? (
        <>
          <Text style={[ui.error, { marginBottom: 4 }]}>{t.couldntLoad(error)}</Text>
          <Option icon="refresh" label={t.tryAgain} onPress={load} />
        </>
      ) : !day ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        !already && day.reasons.map((r) => <Option key={r.id} icon="document-text-outline" label={r.name} onPress={() => choose(r)} />)
      )}
      <Option icon="notifications-off-outline" label={already ? t.onlyAlarm : t.dontRegister} hint={already ? undefined : t.dontRegisterHint} onPress={onlyAlarm} />
    </Dialog>
  );
}

function Option(props: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  return (
    <Pressable onPress={props.onPress} accessibilityRole="button" android_ripple={{ color: colors.border }} style={styles.option}>
      <Ionicons name={props.icon} size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={ui.label}>{props.label}</Text>
        {props.hint && <Text style={styles.hint}>{props.hint}</Text>}
      </View>
    </Pressable>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  text: { fontSize: 14, color: colors.muted, marginBottom: 8 },
  loading: { marginVertical: 24 },
  option: {
    flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8,
    borderTopWidth: 1, borderColor: colors.border,
  },
  hint: { fontSize: 13, color: colors.muted, marginTop: 1 },
}));
