// Keeps everything in step: fetched schedule + settings -> plan -> native alarms, notifications and widgets.

import { AlarmEngine, type Plan } from "../../modules/alarm-engine";
import { addDays, dateKey, dateToHhmm } from "../../../lib/times";
import type { Day } from "../../../lib/types";
import {
  assignmentsDue,
  ignoreReason,
  isOutdated,
  lessonKey,
  placeLessons,
  planAssignmentChecks,
  planChecks,
  planHomework,
  planWakes,
  type PlannedCheck,
} from "../../../lib/wake";
import { configSaved, getConfig, initConfig } from "../config/store";
import { errorText, text } from "../i18n";
import { joinGroup, notifyEvaluated, notifyInvitations, planDeadlineNotifications, type JoinRequest } from "./assignmentNews";
import { loadStored, updateAssignments, type StoredAssignments } from "./assignments";
import { updateAutomatically } from "./appUpdate";
import { asksForReason, registeredAbsence } from "./absenceSettings";
import { isSetUp } from "../types";
import { takeFormatProblem } from "./studieFormat";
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
let lastAssignments: Date | null = null;

/** Whether there is any reason to look for news about assignments. */
function wantsAssignments(): boolean {
  const { useLogin, notifications: n } = getConfig();
  return useLogin && (n.invitations.enabled || n.deadlines.enabled || n.evaluations.enabled);
}

const assignmentsCheckedAt = async (): Promise<Date | null> => lastAssignments ?? (await loadStored())?.updatedAt ?? null;

/**
 * The login no longer works, but there is still a schedule from before. The alarm keeps following it, or a password
 * that has expired would make the user oversleep. After logging out nothing is stored.
 */
const isSignedOut = (days: Day[]): boolean => {
  const config = getConfig();
  return config.useLogin && !isSetUp(config) && days.length > 0;
};

async function buildPlan(): Promise<Plan> {
  const config = getConfig();
  const now = new Date();
  const { days, updatedAt } = await loadCurrent();
  const usable = isSetUp(config);
  const t = text();
  const texts = { ...t.plan, dayLabel: t.dayLabel };
  const followed = usable || isSignedOut(days);
  const wakes = followed ? planWakes(days, config, texts, now) : [];
  const { homework } = config.notifications;

  const checks = followed
    ? planChecks(days, config, wakes, config.scheduleUpdate, homework.enabled, lastAttempt ?? updatedAt, now)
    : [];
  if (usable && wantsAssignments()) {
    checks.push(...planAssignmentChecks(config.assignmentUpdate, config.night, checks, await assignmentsCheckedAt(), now));
    checks.sort((a, b) => a.at - b.at);
  }

  // The widget can also look back at last week, if it is stored.
  const [monday] = currentMondays(now);
  const lastWeek = (await loadWeek(addDays(monday, -7)))?.days ?? [];
  const byDate = new Map([...lastWeek, ...days].map((d) => [dateKey(d.date), d]));

  return {
    language: config.language,
    dark: config.darkMode,
    wakes,
    homework: homework.enabled ? planHomework(days, config, homework, texts, now) : [],
    deadlines: await planDeadlineNotifications(now),
    checks,
    days: Array.from({ length: 21 }, (_, i) => {
      const date = addDays(monday, i - 7);
      const day = byDate.get(dateKey(date));
      return {
        date: dateKey(date),
        label: t.dayLabel(date),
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
    absence: {
      ask: asksForReason(config),
      registered: (usable && registeredAbsence(config)?.date) || null,
    },
    channels: config.notifications,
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

/** Fetches the assignments and updates everything that depends on them. */
export async function syncAssignments(background = false): Promise<StoredAssignments> {
  lastAssignments = new Date();
  try {
    const before = await loadStored();
    const stored = await updateAssignments();
    if (before) notifyEvaluated(before.assignments, stored.assignments);
    return stored;
  } finally {
    // What has been handed in no longer needs a countdown. Also after a failure, like in sync.
    await replan(background);
  }
}

/** Looks for everything there can be a notification about, if the user wants any of them. */
export async function checkAssignments(background = false): Promise<void> {
  if (!wantsAssignments()) return;
  const { assignments } = await syncAssignments(background);
  await notifyInvitations(assignments);
}

// ───────────────────────── background checks ─────────────────────────

export interface CheckRequest {
  /** "button": the button of a notification was tapped. */
  reason: PlannedCheck["reason"] | "button";
  /** What that button is for. */
  work?: string;
  /** iOS only gives most checks half a minute, too little for the class server to compare its copy with Studie+. */
  short?: boolean;
}

/** Whether there is still a check to come before the next alarm. Then there is no reason to worry anyone yet. */
function checksAgain(): boolean {
  const { checkBefore, lastCheck } = getConfig().scheduleUpdate;
  const wake = AlarmEngine?.getState().nextWake;
  return !!wake && checkBefore > lastCheck && wake.at - Date.now() > (lastCheck + 1) * 60_000;
}

/**
 * Notifies the user, once, that Studie+ has changed in a way that can make the alarm wrong. Trying again doesn't help
 * against that, so it doesn't wait like the other problems.
 */
function tellAboutFormat(): boolean {
  const { useLogin, notifications } = getConfig();
  if (!useLogin || !notifications.problems.enabled) return false;
  const status = takeFormatProblem();
  if (!status) return false;
  const { problems, format } = text();
  AlarmEngine?.notifyProblem(problems.formatTitle, status.state === "guessed" ? format.guessed : format.unreadable, true);
  return true;
}

/** Runs without any screen, started by the native side at the times planned in planChecks. */
export async function backgroundCheck(request: CheckRequest): Promise<void> {
  await check(request);
  await configSaved();
  // Last, because installing an update closes the app. Someone who pressed a button is still waiting.
  if (request.reason !== "button")
    await updateAutomatically().catch((e) => console.warn("Could not update the app", e));
}

async function check({ reason, work, short = false }: CheckRequest): Promise<void> {
  await initConfig();
  if (reason === "button") {
    await joinGroup(JSON.parse(work ?? "{}") as JoinRequest);
    return;
  }
  const config = getConfig();
  if (!isSetUp(config)) {
    // Every check reminds the user, until the stored schedule has run out.
    const { problems, errors, loginFailure } = text();
    if (isSignedOut((await loadCurrent()).days)) {
      AlarmEngine?.notifyProblem(problems.loginTitle, problems.login(config.loginProblem ? loginFailure[config.loginProblem] : errors.notLoggedIn), false);
      await replan(true);
    }
    return;
  }
  try {
    // The alarm comes first.
    if (reason !== "assignments") await sync({ precise: reason === "wake" && !short, background: true });
    tellAboutFormat();
    if (reason === "assignments" || assignmentsDue(config.assignmentUpdate, config.night, await assignmentsCheckedAt(), new Date()))
      await checkAssignments(true).catch((e) => {
        if (e instanceof LoginRejectedError) throw e;
        // Tried again at the next check. The schedule and the alarm are fine.
        console.warn("Could not check the assignments", e);
      });
  } catch (e) {
    const message = errorText(e);
    console.warn(`Background check (${reason}) failed:`, message);
    const { problems } = text();
    if (config.notifications.problems.enabled && !tellAboutFormat()) {
      if (e instanceof LoginRejectedError) {
        AlarmEngine?.notifyProblem(
          problems.loginTitle,
          problems.login(message),
          false,
        );
      } else if (reason === "wake" && !checksAgain()) {
        AlarmEngine?.notifyProblem(
          problems.checkTitle,
          problems.check(message),
          false,
        );
      } else if (reason !== "assignments") {
        // One failure is nothing to worry about, but nobody would notice if all of them fail.
        const { days, updatedAt } = await loadCurrent();
        if (isOutdated(days, updatedAt, new Date()))
          AlarmEngine?.notifyProblem(problems.outdatedTitle, problems.outdated(message), false);
      }
    }
  }
}
