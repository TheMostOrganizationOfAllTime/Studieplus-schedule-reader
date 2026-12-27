import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { errorText, useText } from "../i18n";
import { checkAssignments, sync } from "../lib/sync";
import type { ScheduleUpdateSettings } from "../types";
import { TimeField } from "./TimeField";
import { TimeListEditor } from "./TimeListEditor";
import { Button, Section, Segmented, Stepper, colors, ui } from "./ui";

export function ScheduleUpdateSection() {
  const { config, update } = useConfig();
  const text = useText();
  const t = text.updates;
  const settings = config.scheduleUpdate;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (patch: Partial<ScheduleUpdateSettings>) =>
    update({ scheduleUpdate: { ...settings, ...patch } });

  const requestUpdate = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await sync();
      await checkAssignments();
      setStatus({ ok: true, text: t.updated });
    } catch (e) {
      setStatus({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title={t.title}
      description={Platform.OS === "ios" ? t.textIos : t.text}
    >
      <Segmented
        value={settings.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: "times", label: t.atTimes },
          { value: "interval", label: t.every },
        ]}
      />
      {settings.mode === "times" ? (
        <TimeListEditor times={settings.times} onChange={(times) => set({ times })} />
      ) : (
        <View style={ui.row}>
          <Text style={ui.label}>{t.interval}</Text>
          <TimeField
            value={settings.interval}
            onChange={(interval) => interval >= "00:15" && set({ interval })}
          />
        </View>
      )}
      <Stepper
        label={t.lastCheck}
        hint={t.lastCheckHint}
        value={settings.checkBefore}
        onChange={(checkBefore) => set({ checkBefore })}
        unit={text.minutes}
        min={10}
        max={240}
      />
      <Button
        title={busy ? t.updating : t.updateNow}
        onPress={requestUpdate}
        disabled={busy}
      />
      {status && (
        <Text style={status.ok ? { color: colors.accent, marginTop: 8 } : [ui.error, { marginTop: 8 }]}>
          {status.text}
        </Text>
      )}
    </Section>
  );
}
