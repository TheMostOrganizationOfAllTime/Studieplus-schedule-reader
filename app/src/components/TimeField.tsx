import { useState } from "react";
import { Pressable, Text } from "react-native";
import { dateToHhmm, hhmmToDate } from "../../../lib/times";
import { PickerDialog } from "./PickerDialog";
import { useUi } from "./ui";

interface Props {
  value: string; // "HH:mm"
  onChange: (value: string) => void;
}

export function TimeField({ value, onChange }: Props) {
  const ui = useUi();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={ui.input}>
        <Text style={ui.label}>{value}</Text>
      </Pressable>
      {open && (
        <PickerDialog
          value={hhmmToDate(value)}
          mode="time"
          onPick={(date) => {
            setOpen(false);
            onChange(dateToHhmm(date));
          }}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}