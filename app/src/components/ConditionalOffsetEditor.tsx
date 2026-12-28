import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { encodeOffset, parseOffset, type Offset } from "../../../lib/offsets";
import { useText } from "../i18n";
import type { Texts } from "../i18n/en";
import { TimeField } from "./TimeField";
import { useColors } from "./colors";
import { IconButton, Segmented, useUi } from "./ui";

/** "First lesson 08:00–09:00: wake 60 min before" */
function describe(condition: string, offset: string, t: Texts["specialCases"]): string {
  const [from, to] = condition.split("-");
  const o = parseOffset(offset);
  const action = !o ? offset : o.kind === "before" ? t.wakeBefore(o.minutes) : t.wakeAt(o.time);
  return `${to ? t.startsBetween(from, to) : t.startsAt(from)}: ${action}`;
}

interface Props {
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}

export function ConditionalOffsetEditor({ value, onChange }: Props) {
  const colors = useColors();
  const ui = useUi();
  const t = useText().specialCases;
  const [condition, setCondition] = useState<"at" | "range">("range");
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("09:00");
  const [action, setAction] = useState<"before" | "at">("before");
  const [minutes, setMinutes] = useState("60");
  const [wakeAt, setWakeAt] = useState("06:30");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (condition === "range" && from >= to) {
      setError(t.rangeError);
      return;
    }
    let offset: Offset;
    if (action === "before") {
      const n = Number(minutes);
      if (!minutes.trim() || !Number.isInteger(n) || n < 0) {
        setError(t.minutesError);
        return;
      }
      offset = { kind: "before", minutes: n };
    } else {
      offset = { kind: "at", time: wakeAt };
    }
    setError(null);
    const key = condition === "range" ? `${from}-${to}` : from;
    onChange({ ...value, [key]: encodeOffset(offset) });
  };

  const remove = (key: string) => {
    const { [key]: _removed, ...rest } = value;
    onChange(rest);
  };

  return (
    <View>
      {Object.entries(value).sort().map(([key, val]) => (
        <View key={key} style={ui.row}>
          <Text style={[ui.label, { flex: 1 }]}>
            {describe(key, val, t)}
          </Text>
          <IconButton name="close" color={colors.danger} onPress={() => remove(key)} />
        </View>
      ))}

      <Text style={[ui.label, { marginTop: 8, marginBottom: 4 }]}>{t.ifFirst}</Text>
      <Segmented
        value={condition}
        onChange={setCondition}
        options={[
          { value: "at", label: t.atTime },
          { value: "range", label: t.withinRange },
        ]}
      />
      <View style={ui.row}>
        <TimeField value={from} onChange={setFrom} />
        {condition === "range" && (
          <>
            <Text style={ui.label}>{t.to}</Text>
            <TimeField value={to} onChange={setTo} />
          </>
        )}
      </View>

      <Text style={[ui.label, { marginBottom: 4 }]}>{t.wakeMe}</Text>
      <Segmented
        value={action}
        onChange={setAction}
        options={[
          { value: "before", label: t.before },
          { value: "at", label: t.atTime },
        ]}
      />
      <View style={ui.row}>
        {action === "before" ? (
          <>
            <TextInput
              style={[ui.input, { width: 80 }]}
              value={minutes}
              onChangeText={setMinutes}
              keyboardType="number-pad"
            />
            <Text style={ui.label}>{t.minutesBefore}</Text>
          </>
        ) : (
          <TimeField value={wakeAt} onChange={setWakeAt} />
        )}
        <View style={{ flex: 1 }} />
        <IconButton name="add-circle" onPress={add} />
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}