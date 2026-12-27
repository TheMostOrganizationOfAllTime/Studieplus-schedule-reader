import { Text, View } from "react-native";
import { useText } from "../i18n";
import { TimeField } from "./TimeField";
import { useUi } from "./ui";

/** Two times of day. The second one can be on the next day. */
export function TimeRange(props: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const ui = useUi();
  const t = useText();
  const { from, to, onChange } = props;
  return (
    <View style={[ui.row, { marginBottom: 14 }]}>
      <Text style={ui.label}>{t.from}</Text>
      <TimeField value={from} onChange={(time) => onChange(time, to)} />
      <Text style={ui.label}>{t.to}</Text>
      <TimeField value={to} onChange={(time) => onChange(from, time)} />
    </View>
  );
}
