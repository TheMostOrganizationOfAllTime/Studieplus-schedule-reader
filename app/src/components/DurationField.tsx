import { useRef, useState } from "react";
import { Text, TextInput } from "react-native";
import { useText } from "../i18n";
import { Row, useUi } from "./ui";

const MIN_HOURS = 1;

const split = (hours: number) => ({ days: String(Math.floor(hours / 24)), hours: String(hours % 24) });

/** A number of days and hours to type in. 48 hours is also fine, and becomes 2 days when the user is done. */
export function DurationField(props: { label: string; hint?: string; hours: number; onChange: (hours: number) => void }) {
  const ui = useUi();
  const t = useText();
  const [typed, setTyped] = useState(() => split(props.hours));
  const focused = useRef<string | null>(null);

  const total = (v: typeof typed) => Math.max(MIN_HOURS, Number(v.days) * 24 + Number(v.hours));
  const type = (part: keyof typeof typed, value: string) => {
    const next = { ...typed, [part]: value.replace(/\D/g, "") };
    setTyped(next);
    props.onChange(total(next));
  };
  const leave = () => {
    focused.current = null;
    // Not while the user only goes on to the other field.
    setTimeout(() => {
      if (!focused.current) setTyped((v) => split(total(v)));
    }, 50);
  };

  const field = (part: keyof typeof typed, unit: string) => (
    <>
      <TextInput
        style={[ui.input, { width: 56, textAlign: "center" }]}
        value={typed[part]}
        onChangeText={(value) => type(part, value)}
        onFocus={() => { focused.current = part; }}
        onBlur={leave}
        keyboardType="number-pad"
        maxLength={part === "days" ? 2 : 3}
        selectTextOnFocus
        accessibilityLabel={`${props.label}: ${unit}`}
      />
      <Text style={ui.label}>{unit}</Text>
    </>
  );
  return (
    <Row label={props.label} hint={props.hint}>
      {field("days", t.days)}
      {field("hours", t.hours)}
    </Row>
  );
}
