import { Platform } from "react-native";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { notifyInvitations } from "../lib/assignmentNews";
import { syncAssignments } from "../lib/sync";
import type { Config } from "../types";
import { CheckTimes, UpdateNow } from "./CheckTimes";
import { Section, Toggle } from "./ui";

export function AssignmentUpdateSection() {
  const { config, update } = useConfig();
  const t = useText().updates;
  const settings = config.assignmentUpdate;
  const set = (patch: Partial<Config["assignmentUpdate"]>) =>
    update({ assignmentUpdate: { ...settings, ...patch } });

  return (
    <Section title={t.assignments} description={Platform.OS === "ios" ? t.assignmentsTextIos : t.assignmentsText}>
      <CheckTimes settings={settings} onChange={set} />
      {settings.mode === "interval" && (
        <Toggle
          label={t.nightPause} hint={t.nightPauseHint(config.night.from, config.night.to)}
          value={!settings.atNight} onChange={(pause) => set({ atNight: !pause })}
        />
      )}
      <UpdateNow
        update={async () => notifyInvitations((await syncAssignments()).assignments)}
        done={t.updatedAssignments}
      />
    </Section>
  );
}
