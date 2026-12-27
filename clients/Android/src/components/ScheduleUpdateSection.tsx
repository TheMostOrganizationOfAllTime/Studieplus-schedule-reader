import { Platform } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { sync } from "../lib/sync";
import type { ScheduleUpdateSettings } from "../types";
import { CheckTimes, UpdateNow } from "./CheckTimes";
import { Section, Stepper } from "./ui";

export function ScheduleUpdateSection() {
  const { config, update } = useConfig();
  const text = useText();
  const t = text.updates;
  const settings = config.scheduleUpdate;

  const set = (patch: Partial<ScheduleUpdateSettings>) =>
    update({ scheduleUpdate: { ...settings, ...patch } });

  return (
    <Section
      title={t.title}
      description={Platform.OS === "ios" ? t.textIos : t.text}
    >
      <CheckTimes settings={settings} onChange={set} />
      <Stepper
        label={t.lastCheck}
        hint={t.lastCheckHint}
        value={settings.lastCheck}
        onChange={(lastCheck) => set({ lastCheck })}
        unit={text.minutes}
        step={1}
        min={1}
        max={60}
      />
      <Stepper
        label={t.firstCheck}
        hint={settings.checkBefore > settings.lastCheck ? t.firstCheckHint : t.noFirstCheck}
        value={settings.checkBefore}
        onChange={(checkBefore) => set({ checkBefore })}
        unit={text.minutes}
        step={10}
        max={240}
      />
      <UpdateNow update={sync} done={t.updated} />
    </Section>
  );
}
