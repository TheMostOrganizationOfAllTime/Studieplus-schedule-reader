// Decides which news about assignments is worth a notification, and when.
// Platform-neutral and without side effects, like wake.ts.

import { canChange, type Assignment } from "./assignments.ts";
import { dateToHhmm, hhmmToMinutes, isBetween, minutesToHhmm, startOfDayOf, type Night } from "./times.ts";

export interface DeadlineSettings {
  /** Hours before the deadline. */
  before: number;
  /** Whether assignments with more student time are announced earlier. */
  earlier: boolean;
  /** With `earlier`: extra hours of notice for every hour of student time. */
  perHour: number;
  /** The last notifications of a day come this many hours before the night. */
  beforeNight: number;
}

const HOUR_MS = 3_600_000;

/** How many hours before its deadline an assignment is announced, apart from the nights. */
export const hoursBefore = (studentTime: number, s: DeadlineSettings): number =>
  s.before + (s.earlier ? studentTime * s.perHour : 0);

/** The time of day of the last notifications. What would come between this and the end of the night comes at this time instead. */
export const lastTimeOfDay = (s: DeadlineSettings, night: Night): string =>
  minutesToHhmm((hhmmToMinutes(night.from) - s.beforeNight * 60 + 24 * 60) % (24 * 60));

/** When to announce a deadline. Never late or at night, but before that, so there is never less time than asked for. */
export function announceAt(deadline: Date, studentTime: number, s: DeadlineSettings, night: Night): Date {
  const at = new Date(deadline.getTime() - hoursBefore(studentTime, s) * HOUR_MS);
  const time = dateToHhmm(at);
  const last = lastTimeOfDay(s, night);
  if (night.from === night.to || !isBetween(time, last, night.to)) return at;
  const evening = startOfDayOf(at);
  if (time < last) evening.setDate(evening.getDate() - 1);
  evening.setMinutes(hhmmToMinutes(last));
  return evening;
}

export interface Deadline {
  assignment: Assignment;
  /** Epoch ms, also in the past if it should be visible already. */
  from: number;
  deadline: number;
}

/** Every deadline that is still ahead, except for what has been handed in. The closest is first. */
export const planDeadlines = (assignments: Assignment[], s: DeadlineSettings, night: Night, now: Date): Deadline[] =>
  assignments
    .flatMap((a) =>
      a.deadline && a.deadline > now && canChange(a, now)
        ? [{ assignment: a, from: announceAt(a.deadline, a.studentTime, s, night).getTime(), deadline: a.deadline.getTime() }]
        : [],
    )
    .sort((a, b) => a.deadline - b.deadline);

const isEvaluated = (a: Assignment): boolean => a.status !== "open" && a.status !== "handedIn";

/** What the teacher has evaluated, rejected or given another grade since `before`. */
export function newlyEvaluated(before: Assignment[], after: Assignment[]): Assignment[] {
  const old = new Map(before.map((a) => [a.id, a]));
  return after.filter((a) => {
    const was = old.get(a.id);
    return was && isEvaluated(a) && (was.status !== a.status || was.feedback?.grade !== a.feedback?.grade);
  });
}
