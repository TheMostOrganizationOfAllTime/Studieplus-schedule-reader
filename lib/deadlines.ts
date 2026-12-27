// Decides which news about assignments is worth a notification, and when.
// Platform-neutral and without side effects, like wake.ts.

import { canChange, type Assignment } from "./assignments.ts";
import { dateToHhmm, hhmmToMinutes, startOfDayOf } from "./times.ts";

export interface DeadlineSettings {
  /** Hours before the deadline. */
  before: number;
  /** Whether assignments with more student time are announced earlier. */
  earlier: boolean;
  /** With `earlier`: extra hours of notice for every hour of student time. */
  perHour: number;
  /** "HH:mm". Nothing appears between this and the morning, but at this time instead. */
  latest: string;
}

/** The night ends at this time, unless the user has chosen an even earlier one to be the latest. */
const MORNING = "07:00";
const HOUR_MS = 3_600_000;

/** How many hours before its deadline an assignment is announced, apart from the nights. */
export const hoursBefore = (studentTime: number, s: DeadlineSettings): number =>
  s.before + (s.earlier ? studentTime * s.perHour : 0);

/** When to announce a deadline. At night that is moved to the evening before, so there is never less time. */
export function announceAt(deadline: Date, studentTime: number, s: DeadlineSettings): Date {
  const at = new Date(deadline.getTime() - hoursBefore(studentTime, s) * HOUR_MS);
  const time = dateToHhmm(at);
  if (s.latest <= MORNING || (time >= MORNING && time <= s.latest)) return at;
  const evening = startOfDayOf(at);
  if (time < MORNING) evening.setDate(evening.getDate() - 1);
  evening.setMinutes(hhmmToMinutes(s.latest));
  return evening;
}

export interface Deadline {
  assignment: Assignment;
  /** Epoch ms, also in the past if it should be visible already. */
  from: number;
  deadline: number;
}

/** Every deadline that is still ahead, except for what has been handed in. The closest is first. */
export const planDeadlines = (assignments: Assignment[], s: DeadlineSettings, now: Date): Deadline[] =>
  assignments
    .flatMap((a) =>
      a.deadline && a.deadline > now && canChange(a, now)
        ? [{ assignment: a, from: announceAt(a.deadline, a.studentTime, s).getTime(), deadline: a.deadline.getTime() }]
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
