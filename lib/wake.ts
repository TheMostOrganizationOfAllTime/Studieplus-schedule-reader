// Decides what to do with a schedule: which lessons count, when to wake up, and when to notify.
// Platform-neutral and without side effects, so every client (and the tests) can share it.

import { parseOffset } from "./offsets.ts";
import {
  addDays,
  dateKey,
  dateToHhmm,
  hhmmToMinutes,
  isBetween,
  type Night,
  startOfDayOf,
} from "./times.ts";
import type { Day, Lesson } from "./types.ts";

export interface WakeSettings {
  enabled: boolean;
  ignored: { rooms: string[]; subjects: string[]; teachers: string[] };
  /** Keys (see lessonKey) of the single lessons the user has chosen to skip. */
  skippedLessons: string[];
  /** Minutes from waking up to leaving. */
  prep: number;
  /** Minutes it takes to get to school. */
  base: number;
  /** Special cases, see offsets.ts. */
  conditionalOffset: Record<string, string>;
}

// ───────────────────────── which lessons count ─────────────────────────

/** Identifies one lesson on one day. A lesson that is moved gets a new key, so it is no longer skipped. */
export const lessonKey = (l: Lesson): string =>
  `${dateKey(l.start)}T${dateToHhmm(l.start)}|${l.eventId ?? l.title}`;

/** "skip": the user skipped this one lesson. "rule": it matches one of the ignore lists. */
export type IgnoreReason = "skip" | "rule" | null;

export function ignoreReason(l: Lesson, s: WakeSettings): IgnoreReason {
  if (s.skippedLessons.includes(lessonKey(l))) return "skip";
  const has = (list: string[], value: string) =>
    list.some((x) => x.trim().toLowerCase() === value.trim().toLowerCase());
  if (has(s.ignored.subjects, l.subject) || has(s.ignored.subjects, l.title))
    return "rule";
  // A lesson in both a real and a virtual room (or with a second teacher) still has to be attended.
  const all = (list: string[], values: string[]) =>
    values.length > 0 && values.every((v) => has(list, v));
  if (all(s.ignored.rooms, l.rooms) || all(s.ignored.teachers, l.teachers))
    return "rule";
  return null;
}

/** The lessons of a day that the user is expected to show up for, sorted by start. */
export const attended = (day: Day, s: WakeSettings): Lesson[] =>
  day.lessons
    .filter((l) => ignoreReason(l, s) === null)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

/**
 * When the lessons had to be found by searching, the first one can be missing. Then the day as it was known before
 * is kept if it starts earlier: being woken too early is better than too late.
 */
export function keepEarlierStart(day: Day, before: Day | undefined): Day {
  const start = (d: Day) => Math.min(...d.lessons.filter(hasTime).map((l) => l.start.getTime()));
  return day.guessed && before && start(before) < start(day) ? before : day;
}

/** The day the schedule should open on: the day of the current or next lesson, otherwise today. */
export function defaultDay(days: Day[], s: WakeSettings, now: Date): Date {
  const next = days
    .flatMap((d) => attended(d, s))
    .filter((l) => l.end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  return startOfDayOf(next ? next.start : now);
}

// ───────────────────────── when to wake up ─────────────────────────

/** The special case for a first lesson at `hhmm`. An exact time beats a range, a narrow range a wide one. */
export function specialCaseFor(
  hhmm: string,
  cases: Record<string, string>,
): string | null {
  const at = hhmmToMinutes(hhmm);
  let best: string | null = null;
  let bestWidth = Infinity;
  for (const [key, value] of Object.entries(cases)) {
    const [from, to = from] = key.split("-");
    const a = hhmmToMinutes(from);
    const b = hhmmToMinutes(to);
    if (at < a || at > b || b - a >= bestWidth) continue;
    best = value;
    bestWidth = b - a;
  }
  return best;
}

/** When to wake up for a day whose first lesson starts at `start`. */
export function wakeTimeFor(start: Date, s: WakeSettings): Date {
  const before = (minutes: number) =>
    new Date(start.getTime() - minutes * 60_000);
  const special = specialCaseFor(dateToHhmm(start), s.conditionalOffset);
  const offset = special === null ? null : parseOffset(special);
  if (offset?.kind === "before") return before(offset.minutes);
  if (offset?.kind === "at") {
    const at = startOfDayOf(start);
    at.setMinutes(hhmmToMinutes(offset.time));
    if (at < start) return at; // a time after the lesson has started can't be right
  }
  return before(s.prep + s.base);
}

// ───────────────────────── layout ─────────────────────────

export interface Placed {
  lesson: Lesson;
  /** Lessons that overlap (directly or through each other) share a cluster and sit in lanes side by side. */
  cluster: number;
  lane: number;
  lanes: number;
}

export function placeLessons(lessons: Lesson[]): Placed[] {
  const sorted = [...lessons].sort(
    (a, b) =>
      a.start.getTime() - b.start.getTime() ||
      b.end.getTime() - a.end.getTime(),
  );
  const placed: Placed[] = [];
  let group: Placed[] = [];
  let laneEnds: number[] = [];
  let cluster = -1;
  const close = () => group.forEach((p) => (p.lanes = laneEnds.length));
  for (const lesson of sorted) {
    const start = lesson.start.getTime();
    if (group.length === 0 || start >= Math.max(...laneEnds)) {
      close();
      group = [];
      laneEnds = [];
      cluster++;
    }
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = lesson.end.getTime();
    const p = { lesson, cluster, lane, lanes: 1 };
    group.push(p);
    placed.push(p);
  }
  close();
  return placed;
}

// ───────────────────────── the plan ─────────────────────────

/** What the plan says in its own words, in the language of whoever reads it. */
export interface PlanTexts {
  lesson: string; // for one without a name
  /** "Wed 9 Dec" */
  dayLabel: (d: Date) => string;
  /** `from`: the day on which it is shown. */
  homeworkFor: (d: Date, from: Date) => string;
  noHomeworkFor: (d: Date, from: Date) => string;
}

export interface PlannedWake {
  date: string; // "2026-12-09"
  at: number; // epoch ms, like every other time in the plan
  lessonStart: number;
  day: string; // "Wed 9 Dec"
  title: string; // "Biologi B"
  text: string; // "08:15 · D2221 · lsv"
}

export interface PlannedHomework {
  at: number;
  title: string;
  text: string;
}

export interface PlannedCheck {
  at: number;
  /**
   * "wake" checks belong to a date, and aren't needed if that day is skipped.
   * "assignments" checks leave the schedule alone.
   */
  reason: "wake" | "homework" | "routine" | "assignments";
  date: string | null;
}

export const placeAndTime = (l: Lesson): string =>
  [dateToHhmm(l.start), l.rooms.join(", "), l.teachers.join(", ")]
    .filter(Boolean)
    .join(" · ");

/** An entry for the whole day starts at midnight. That isn't a time to get up for. */
const hasTime = (l: Lesson): boolean => dateToHhmm(l.start) !== "00:00";

/** One wake-up for every coming day with lessons. */
export function planWakes(
  days: Day[],
  s: WakeSettings,
  texts: PlanTexts,
  now: Date,
): PlannedWake[] {
  if (!s.enabled) return [];
  return days
    .flatMap((day) => {
      const first = attended(day, s).find(hasTime);
      if (!first || first.start <= now) return [];
      return [
        {
          date: dateKey(day.date),
          at: wakeTimeFor(first.start, s).getTime(),
          lessonStart: first.start.getTime(),
          day: texts.dayLabel(day.date),
          title: first.title || texts.lesson,
          text: placeAndTime(first),
        },
      ];
    })
    .sort((a, b) => a.at - b.at);
}

export interface HomeworkSettings {
  /** "next": the next day with lessons, so Friday's notification is about Monday. */
  target: "next" | "tomorrow";
  whenNone: boolean;
}

/** One notification at the end of every coming school day, listing the homework for the next one. */
export function planHomework(
  days: Day[],
  s: WakeSettings,
  h: HomeworkSettings,
  texts: PlanTexts,
  now: Date,
): PlannedHomework[] {
  return days.flatMap((day) => {
    const at = lastEnd(day, s);
    if (at === null || at <= now.getTime()) return [];
    const target = days.find((d) =>
      h.target === "tomorrow"
        ? dateKey(d.date) === dateKey(addDays(day.date, 1))
        : d.date > day.date && attended(d, s).length > 0,
    );
    if (!target) return [];
    const lines = target.lessons
      .filter((l) => l.homework && ignoreReason(l, s) !== "skip")
      .map((l) => `${l.title || texts.lesson}: ${l.homework.replace(/\s+/g, " ")}`);
    if (lines.length === 0) {
      if (!h.whenNone) return [];
      return [{ at, title: texts.noHomeworkFor(target.date, day.date), text: "" }];
    }
    return [
      { at, title: texts.homeworkFor(target.date, day.date), text: [...new Set(lines)].join("\n") },
    ];
  });
}

const lastEnd = (day: Day, s: WakeSettings): number | null => {
  const ends = attended(day, s).map((l) => l.end.getTime());
  return ends.length > 0 ? Math.max(...ends) : null;
};

/** Checks that come again and again. */
export interface RoutineSettings {
  mode: "times" | "interval";
  times: string[];
  interval: string; // "HH:mm"
}

export interface CheckSettings extends RoutineSettings {
  /** Minutes before the alarm. Early enough to find a lesson that has been moved forward. 0 = not at all. */
  checkBefore: number;
  /** Minutes before the alarm at which the schedule is checked one last time. */
  lastCheck: number;
}

const HOMEWORK_CHECK_MINUTES = 3;
const DAYS_OF_CHECKS = 7;
/** Each check plans the next ones. So that never ends, every day of this many has at least one, at this time. */
const DAYS_WITH_A_CHECK = 14;
const DAILY_CHECK = "16:00";

/** At the chosen times, or the chosen interval after the last update. */
function planRoutine(c: RoutineSettings, lastUpdate: Date | null, now: Date): number[] {
  const result: number[] = [];
  if (c.mode === "times") {
    for (let i = 0; i < DAYS_OF_CHECKS; i++) {
      for (const time of c.times) {
        const at = addDays(now, i);
        at.setMinutes(hhmmToMinutes(time));
        result.push(at.getTime());
      }
    }
  } else {
    const step = Math.max(15, hhmmToMinutes(c.interval)) * 60_000;
    let at = (lastUpdate ?? now).getTime() + step;
    if (at <= now.getTime()) at = now.getTime() + 60_000; // overdue
    const until = addDays(now, DAYS_OF_CHECKS).getTime();
    for (; at < until; at += step) result.push(at);
  }
  return result.filter((at) => at > now.getTime()).sort((a, b) => a - b);
}

/** When to fetch the schedule again. */
export function planChecks(
  days: Day[],
  s: WakeSettings,
  wakes: PlannedWake[],
  c: CheckSettings,
  homework: boolean,
  lastUpdate: Date | null,
  now: Date,
): PlannedCheck[] {
  const before = c.checkBefore > c.lastCheck ? [c.checkBefore, c.lastCheck] : [c.lastCheck];
  const checks: PlannedCheck[] = wakes.flatMap((w) =>
    before.map((minutes) => ({ at: w.at - minutes * 60_000, reason: "wake" as const, date: w.date })),
  );
  if (homework) {
    for (const day of days) {
      const end = lastEnd(day, s);
      if (end !== null)
        checks.push({
          at: end - HOMEWORK_CHECK_MINUTES * 60_000,
          reason: "homework",
          date: null,
        });
    }
  }
  for (const at of planRoutine(c, lastUpdate, now))
    checks.push({ at, reason: "routine", date: null });
  // The ones for an alarm don't count, because they are dropped when the day is skipped.
  const covered = new Set(checks.filter((x) => x.date === null).map((x) => dateKey(new Date(x.at))));
  for (let i = 0; i < DAYS_WITH_A_CHECK; i++) {
    const at = addDays(now, i);
    if (covered.has(dateKey(at))) continue;
    at.setMinutes(hhmmToMinutes(DAILY_CHECK));
    checks.push({ at: at.getTime(), reason: "routine", date: null });
  }
  return checks
    .filter((x) => x.at > now.getTime())
    .sort((a, b) => a.at - b.at);
}

/** With one check a day, this is two in a row that failed. */
const OUTDATED_MS = 36 * 3_600_000;

/** Whether the stored schedule is too old to trust that there is nothing to get up for. */
export const isOutdated = (days: Day[], updatedAt: Date | null, now: Date): boolean =>
  !updatedAt ||
  now.getTime() - updatedAt.getTime() > OUTDATED_MS ||
  !days.some((d) => dateKey(d.date) === dateKey(addDays(now, 1)));

export interface AssignmentCheckSettings extends RoutineSettings {
  /** Only with an interval: chosen times always count. */
  atNight: boolean;
}

/**
 * A check of the schedule that is this close also checks the assignments, so the phone only wakes up once.
 * Android can also hold back a second check for some minutes, and the one before the alarm mustn't be late.
 */
const TOGETHER_MS = 15 * 60_000;

/** When to fetch the assignments, apart from the `others` that are close enough to do it too. */
export function planAssignmentChecks(
  c: AssignmentCheckSettings,
  night: Night,
  others: PlannedCheck[],
  lastUpdate: Date | null,
  now: Date,
): PlannedCheck[] {
  const quiet = c.mode === "interval" && !c.atNight;
  const times = planRoutine(c, lastUpdate, now).map((at) => {
    const morning = new Date(at);
    const time = dateToHhmm(morning);
    if (!quiet || !isBetween(time, night.from, night.to)) return at;
    if (time >= night.to) morning.setDate(morning.getDate() + 1);
    morning.setHours(0, hhmmToMinutes(night.to), 0, 0);
    return morning.getTime();
  });
  return [...new Set(times)]
    .filter((at) => !others.some((o) => Math.abs(o.at - at) <= TOGETHER_MS))
    .map((at) => ({ at, reason: "assignments", date: null }));
}

/** Whether a check of the schedule that runs now should also check the assignments. */
export const assignmentsDue = (c: AssignmentCheckSettings, night: Night, lastUpdate: Date | null, now: Date): boolean =>
  !lastUpdate ||
  planAssignmentChecks(c, night, [], lastUpdate, lastUpdate).some(({ at }) => at <= now.getTime() + TOGETHER_MS);
