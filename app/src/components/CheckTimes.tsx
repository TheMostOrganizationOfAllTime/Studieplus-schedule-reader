import { useState } from "react";
import { Text, View } from "react-native";
import type { RoutineSettings } from "../../../lib/wake";
import { errorText, useText } from "../i18n";
import { TimeField } from "./TimeField";
import { TimeListEditor } from "./TimeListEditor";
import { useColors } from "./colors";
import { Button, Segmented, useUi } from "./ui";

/** Chooses when something is checked: at fixed times, or every so often. */
export function CheckTimes(props: { settings: RoutineSettings; onChange: (patch: Partial<RoutineSettings>) => void }) {
  const ui = useUi();
  const t = useText().updates;
  const { settings, onChange } = props;
  return (
    <>
      <Segmented
        value={settings.mode}
        onChange={(mode) => onChange({ mode })}
        options={[
          { value: "times", label: t.atTimes },
          { value: "interval", label: t.every },
        ]}
      />
      {settings.mode === "times" ? (
        <TimeListEditor times={settings.times} onChange={(times) => onChange({ times })} />
      ) : (
        <View style={ui.row}>
          <Text style={ui.label}>{t.interval}</Text>
          <TimeField
            value={settings.interval}
            onChange={(interval) => interval >= "00:15" && onChange({ interval })}
          />
        </View>
      )}
    </>
  );
}

/** A button that updates right away and says how it went. */
export function UpdateNow({ title, update, done, failed }: {
  title?: string;
  update: () => Promise<unknown>;
  done: string;
  /** Said instead of the error. */
  failed?: string;
}) {
  const colors = useColors();
  const ui = useUi();
  const t = useText().updates;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await update();
      setStatus({ ok: true, text: done });
    } catch (e) {
      setStatus({ ok: false, text: failed ?? errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button title={busy ? t.updating : (title ?? t.updateNow)} onPress={run} disabled={busy} />
      {status && (
        <Text style={status.ok ? { color: colors.accent, marginTop: 8 } : [ui.error, { marginTop: 8 }]}>
          {status.text}
        </Text>
      )}
    </>
  );
}
