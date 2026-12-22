import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { sync } from "../lib/sync";
import type { ScheduleUpdateSettings } from "../types";
import { TimeField } from "./TimeField";
import { TimeListEditor } from "./TimeListEditor";
import { Button, Section, Segmented, Stepper, colors, ui } from "./ui";

export function ScheduleUpdateSection() {
  const { config, update } = useConfig();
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
      setStatus({ ok: true, text: "Updated this and next week" });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "Internal error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title="Schedule updates"
      description={
        Platform.OS === "ios"
          ? "When the app should look for changes on its own. The iPhone has the last word: it can be later, or not at all if you have swiped the app away. Opening the app always checks."
          : "When the app looks for changes on its own. It also checks right before the homework notification."
      }
    >
      <Segmented
        value={settings.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: "times", label: "At times of day" },
          { value: "interval", label: "Every…" },
        ]}
      />
      {settings.mode === "times" ? (
        <TimeListEditor times={settings.times} onChange={(times) => set({ times })} />
      ) : (
        <View style={ui.row}>
          <Text style={ui.label}>Update every (hh:mm)</Text>
          <TimeField
            value={settings.interval}
            onChange={(interval) => interval >= "00:15" && set({ interval })}
          />
        </View>
      )}
      <Stepper
        label="Last check before the alarm"
        hint="If your first lesson was cancelled or moved, the alarm moves too"
        value={settings.checkBefore}
        onChange={(checkBefore) => set({ checkBefore })}
        unit="min"
        min={10}
        max={240}
      />
      <Button
        title={busy ? "Updating…" : "Update now"}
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
