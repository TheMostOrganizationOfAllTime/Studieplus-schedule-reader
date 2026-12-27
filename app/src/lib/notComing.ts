// Not coming one day: the alarm is turned off, and Studie+ can be given a reason for the absence.

import { AlarmEngine } from "../../modules/alarm-engine";
import { getAbsenceDay, registerAbsence, removeAbsence, type AbsenceDay, type AbsenceReason } from "../../../lib/absence";
import { parseIsoDate } from "../../../lib/times";
import { getConfig, updateConfig } from "../config/store";
import { text } from "../i18n";
import { registeredAbsence } from "./absenceSettings";
import { change, read } from "./assignments";
import { replan } from "./sync";
import { ownerOf } from "./updateSchedule";

const dayOf = (date: string): Date => {
  const day = parseIsoDate(date);
  if (!day) throw new Error(`Not a date: ${date}`);
  return day;
};

export const loadAbsenceDay = (date: string): Promise<AbsenceDay> => read((cfg) => getAbsenceDay(cfg, dayOf(date)));

/** Can be called again after a failure: a reason that got through after all isn't registered twice. */
export async function register(date: string, reason: AbsenceReason): Promise<void> {
  const owner = ownerOf(getConfig());
  const absence = await change(async (cfg) => {
    const load = () => getAbsenceDay(cfg, dayOf(date));
    const day = await load();
    const same = (d: AbsenceDay) => d.registered.find((a) => a.reasonId === reason.id);
    const before = same(day);
    if (before) return before;
    if (day.registered.length > 0) throw new Error(text().notComing.already(day.registered[0].name));
    try {
      return await registerAbsence(cfg, day, reason);
    } catch (e) {
      // The answer can get lost on the way back.
      const made = await load().then(same, () => undefined);
      if (!made) throw e;
      return made;
    }
  });
  updateConfig({
    registeredAbsence: {
      owner, date, id: absence.id, reasonId: absence.reasonId, name: absence.name,
      from: absence.from.getTime(), to: absence.to.getTime(), removing: false,
    },
  });
  await replan();
}

/** Takes the registered reason back. If that fails it is remembered, so the user can try again. */
export async function takeBack(): Promise<void> {
  const absence = registeredAbsence(getConfig());
  if (!absence) return;
  updateConfig({ registeredAbsence: { ...absence, removing: true } });
  await change((cfg) => removeAbsence(cfg, { ...absence, from: new Date(absence.from), to: new Date(absence.to) }));
  updateConfig({ registeredAbsence: null });
  await replan();
}

/** Coming after all. The alarm is first, because it matters most. */
export async function undoNotComing(): Promise<void> {
  const skipDate = AlarmEngine?.getState().skipDate;
  AlarmEngine?.setSkipping(false);
  if (skipDate && registeredAbsence(getConfig())?.date === skipDate) await takeBack();
}
