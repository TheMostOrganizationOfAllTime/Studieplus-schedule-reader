// Keeps everything in step: fetched schedule + settings -> plan -> native alarms, notifications and widgets.

import { AlarmEngine, type Plan } from "../../modules/alarm-engine";
import { addDays, dateKey, dateToHhmm } from "../../../../lib/times";
import type { Day } from "../../../../lib/types";
import {
  dayLabel,
  ignoreReason,
  lessonKey,
  placeLessons,
  planChecks,
  planHomework,
  planWakes,
  type PlannedCheck,
} from "../../../../lib/wake";
import { configSaved, getConfig, initConfig } from "../config/store";
import { isSetUp } from "../types";
import {
  currentMondays,
  loadWeek,
  LoginRejectedError,
  updateSchedule,
} from "./updateSchedule";

// ───────────────────────── telling the screens about new schedules ─────────────────────────

const listeners = new Set<() => void>();

/** Called every time a stored schedule may have changed. */
export function subscribeSchedule(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const scheduleChanged = (): void => listeners.forEach((l) => l());

// ───────────────────────── the plan ─────────────────────────

/** This and next week as stored, with the time of the oldest of the two updates. */
export async function loadCurrent(): Promise<{ days: Day[]; updatedAt: Date | null }> {
  const weeks = await Promise.all(currentMondays().map(loadWeek));
  const days = weeks.flatMap((w) => w?.days ?? []);
  const times = weeks.flatMap((w) => (w ? [w.updatedAt.getTime()] : []));
  return { days, updatedAt: times.length ? new Date(Math.min(...times)) : null };
}

/** The last time a fetch was tried, so a failing one is retried at the usual pace. */
let lastAttempt: Date | null = null;

async function buildPlan(): Promise<Plan> {
  const config = getConfig();
  const now = new Date();
  const { days, updatedAt } = await loadCurrent();
  const usable = isSetUp(config);
  const wakes = usable ? planWakes(days, config, now) : [];
  const { homework, morning, problems } = config.notifications;

  // The widget can also look back at last week, if it is stored.
  const [monday] = currentMondays(now);
  const lastWeek = (await loadWeek(addDays(monday, -7)))?.days ?? [];
  const byDate = new Map([...lastWeek, ...days].map((d) => [dateKey(d.date), d]));

  return {
    wakes,
    homework: homework.enabled ? planHomework(days, config, homework, now) : [],
    checks: usable
      ? planChecks(days, config, wakes, config.scheduleUpdate, homework.enabled, lastAttempt ?? updatedAt, now)
      : [],
    days: Array.from({ length: 21 }, (_, i) => {
      const date = addDays(monday, i - 7);
      const day = byDate.get(dateKey(date));
      return {
        date: dateKey(date),
        label: dayLabel(date),
        known: day !== undefined,
        lessons: placeLessons(day?.lessons ?? []).map(({ lesson: l, ...place }) => ({
          key: lessonKey(l),
          start: l.start.getTime(),
          end: l.end.getTime(),
          time: `${dateToHhmm(l.start)}-${dateToHhmm(l.end)}`,
          title: l.title || "?",
          teachers: l.teachers.join(", "),
          rooms: l.rooms.join(", "),
          kind: lessonKind(l),
          ignored: ignoreReason(l, config),
          ...place,
        })),
      };
    }),
    alarm: config.alarm,
    channels: { homework, morning, problems },
  };
}

/** What Studie+ colors a lesson by: blue with homework, green with only a note, otherwise yellow. */
export const lessonKind = (l: { homework: string; note: string }) =>
  l.homework ? "homework" : l.note ? "note" : "plain";

/** Recalculates alarms, notifications and widgets from the stored schedule and the settings. */
export async function replan(background = false): Promise<void> {
  const plan = await buildPlan();
  AlarmEngine?.setPlan(JSON.stringify(plan), background);
}

/** Fetches this and next week and updates everything that depends on them. */
export async function sync(options: { precise?: boolean; background?: boolean } = {}): Promise<void> {
  lastAttempt = new Date();
  try {
    await updateSchedule(options.precise);
    scheduleChanged();
  } finally {
    // Also after a failure: the next check still has to be planned.
    await replan(options.background);
  }
}

// ───────────────────────── background checks ─────────────────────────

export interface CheckRequest {
  reason: PlannedCheck["reason"];
  /** iOS only gives most checks half a minute, too little for the class server to compare its copy with Studie+. */
  short?: boolean;
}

/** Runs without any screen, started by the native side at the times planned in planChecks. */
export async function backgroundCheck({ reason, short = false }: CheckRequest): Promise<void> {
  await initConfig();
  const config = getConfig();
  if (!isSetUp(config)) return;
  try {
    await sync({ precise: reason === "wake" && !short, background: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal error";
    console.warn(`Background check (${reason}) failed:`, message);
    if (config.notifications.problems.enabled) {
      if (e instanceof LoginRejectedError) {
        AlarmEngine?.notifyProblem(
          "Log in again to keep your alarm up to date",
          `${message}. Until then the alarm follows the last schedule that was fetched.`,
        );
      } else if (reason === "wake") {
        AlarmEngine?.notifyProblem(
          "Couldn't check today's schedule",
          `${message}. The alarm follows the last schedule that was fetched.`,
        );
      }
    }
  }
  await configSaved();
}
