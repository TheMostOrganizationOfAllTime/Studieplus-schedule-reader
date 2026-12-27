// What the settings say about not coming. Apart from notComing.ts, because sync.ts needs it for the plan.

import { addDays, dateKey } from "../../../lib/times";
import { isSetUp, type Config, type RegisteredAbsence } from "../types";
import { ownerOf } from "./updateSchedule";

/** Whether to ask for a reason before turning the alarm off. */
export const asksForReason = (c: Config): boolean => c.notComing.registerAbsence && c.useLogin && isSetUp(c);

/** The day that "not coming" is about: the next one with an alarm, or else tomorrow. The native half does the same. */
export const nextDay = (nextWake: { date: string } | null): string => nextWake?.date ?? dateKey(addDays(new Date(), 1));

/** The absence that the app has registered, if it still matters and belongs to this login. */
export function registeredAbsence(c: Config): RegisteredAbsence | null {
  const absence = c.registeredAbsence;
  return absence && absence.owner === ownerOf(c) && absence.date >= dateKey(new Date()) ? absence : null;
}
