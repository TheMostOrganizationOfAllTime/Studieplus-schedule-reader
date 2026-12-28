// Fetches the schedule and stores each week in its own json file.

import { File, Paths } from "expo-file-system";
import { getWeek, setTokenRefresher } from "../../../lib/apiCore";
import { addDays, dateKey, mondayOf, startOfDayOf } from "../../../lib/times";
import {
  dayFromJSON,
  type Config as LibConfig,
  type Day,
} from "../../../lib/types";
import { keepEarlierStart } from "../../../lib/wake";
import { fetchClassSchedule } from "../api/server";
import { configSaved, getConfig, updateConfig } from "../config/store";
import { text } from "../i18n";
import type { Config } from "../types";
import "./studieFormat"; // before anything is fetched
import { clearLoginCookies, login } from "./unilogin";

export interface StoredWeek {
  updatedAt: Date;
  /** Days that are missing here are unknown. A day without lessons is there with an empty list. */
  days: Day[];
}

/** "schedule_2026-11-09.json": one file per week, named after that week's Monday. */
export const weekFileName = (monday: Date) =>
  `schedule_${dateKey(monday)}.json`;

const weekFile = (monday: Date) =>
  new File(Paths.document, weekFileName(monday));

/** Where a week is written first, so there is always a whole file if the phone stops the app halfway. */
const newWeekFile = (monday: Date) =>
  new File(Paths.document, weekFileName(monday).replace(".json", ".new.json"));

/** Whose schedule a file holds, so another user's schedule is never shown after switching. */
export const ownerOf = (c: Config) =>
  c.useLogin ? `login:${c.instnr}:${c.username.trim().toLowerCase()}` : "server";

function saveWeek(monday: Date, days: Day[]): void {
  const file = newWeekFile(monday);
  if (!file.exists) file.create();
  file.write(
    JSON.stringify({
      monday: dateKey(monday),
      owner: ownerOf(getConfig()),
      updatedAt: new Date().toISOString(),
      days,
    }),
  );
  file.moveSync(weekFile(monday), { overwrite: true });
}

/** Reads a stored week back. Null if that week has never been saved. */
export const loadWeek = async (monday: Date): Promise<StoredWeek | null> =>
  (await readWeek(weekFile(monday))) ?? (await readWeek(newWeekFile(monday)));

async function readWeek(file: File): Promise<StoredWeek | null> {
  try {
    if (!file.exists) return null;
    const data = JSON.parse(await file.text());
    if (data.owner !== ownerOf(getConfig())) return null;
    return {
      updatedAt: new Date(data.updatedAt),
      days: data.days.map(dayFromJSON),
    };
  } catch {
    return null;
  }
}

/** The two weeks that alarms, notifications and the start day are based on. */
export function currentMondays(now = new Date()): [Date, Date] {
  const monday = mondayOf(now);
  return [monday, addDays(monday, 7)];
}

// Only one thing at a time: two logins at once would cancel each other.
let queue: Promise<unknown> = Promise.resolve();
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

/**
 * Updates the current and next week. Throws an Error with a readable message on failure.
 * `precise` is for right before the alarm: the class server then double-checks its own schedule first.
 */
export function updateSchedule(precise = false): Promise<void> {
  return exclusive(() => {
    const mondays = currentMondays();
    return getConfig().useLogin
      ? updateWithUnilogin(mondays)
      : updateFromServer(mondays, precise);
  });
}

/** Updates any single week. Only possible with a personal login. */
export function updateWeek(monday: Date): Promise<void> {
  return exclusive(() => updateWithUnilogin([monday]));
}

// ───────────────────────── personal login ─────────────────────────

/** Thrown when the saved username or password no longer works. */
export class LoginRejectedError extends Error {}

const RELOGIN_COOLDOWN_MS = 10 * 60_000;
let lastForcedLogin = 0;

/** Errors that a new login can fix: Studie+ got a new version, or it sent us to the login page or another page. */
const newLoginMayHelp = (e: unknown) =>
  e instanceof Error && /HTTP 500|did not return a schedule|redirected the request/.test(e.message);

/**
 * Runs `work` with the saved session and logs in again, at most once, if the session is no longer accepted.
 * `alsoFor` says which other errors could mean that. Only to be used inside of `exclusive`.
 */
export async function withSession<T>(
  work: (cfg: LibConfig) => Promise<T>,
  alsoFor: (e: unknown) => boolean = () => false,
): Promise<T> {
  const config = getConfig();
  if (!config.utoken) throw new Error(config.loginProblem ? text().loginFailure[config.loginProblem] : text().errors.notLoggedIn);

  // The config lib/apiCore.ts expects. getWeek doesn't use the id ranges.
  const cfg: LibConfig = {
    instnr: config.instnr,
    utoken: config.utoken,
    permutation: config.permutation,
    strongName: config.strongName,
    minRoomId: 0,
    maxRoomId: 0,
    minTeacherId: 0,
    maxTeacherId: 0,
  };

  let renewed = false;
  const renew = async () => {
    if (renewed) throw new Error(text().errors.loginNotAccepted);
    renewed = true;
    // The phone can fail to read it. Unilogin would say it is wrong, and then it would never be tried again.
    if (!config.password) throw new Error(text().errors.notLoggedIn);
    const result = await login(config.username, config.password, config.instnr);
    if (!result.ok) {
      const message = text().loginFailure[result.reason];
      if (result.reason === "invalid-username" || result.reason === "invalid-password") {
        // Trying a wrong password again and again could lock the account.
        updateConfig({ utoken: null, loginProblem: result.reason });
        throw new LoginRejectedError(message);
      }
      throw new Error(message);
    }
    cfg.utoken = result.token;
    if (result.params) Object.assign(cfg, result.params);
    updateConfig({ utoken: result.token, loginProblem: null, ...(result.params ?? {}) });
    return result.token;
  };
  setTokenRefresher(renew);

  try {
    return await work(cfg);
  } catch (e) {
    if (!newLoginMayHelp(e) && !alsoFor(e)) throw e;
    if (!renewed) {
      if (Date.now() - lastForcedLogin < RELOGIN_COOLDOWN_MS) throw e;
      lastForcedLogin = Date.now();
      await renew();
    }
    return work(cfg);
  }
}

async function updateWithUnilogin(mondays: Date[]): Promise<void> {
  // Fetch everything first, so a failure doesn't leave one week updated and the other not.
  const weeks = await withSession(async (cfg) => {
    const fetched: { monday: Date; days: Day[] }[] = [];
    for (const monday of mondays)
      fetched.push({ monday, days: await getWeek(cfg, monday) });
    return fetched;
  });
  for (const { monday, days } of weeks) {
    const stored = days.some((d) => d.guessed) ? ((await loadWeek(monday))?.days ?? []) : [];
    saveWeek(monday, days.map((d) => keepEarlierStart(d, stored.find((s) => dateKey(s.date) === dateKey(d.date)))));
  }
}

/** Removes the login from the phone, with everything that was fetched with it. */
export function logOut(): Promise<void> {
  // In the queue, so a check that is running can't save anything afterwards.
  return exclusive(async () => {
    updateConfig({ username: "", password: "", utoken: null, loginProblem: null, registeredAbsence: null });
    for (const entry of Paths.document.list())
      if (entry instanceof File && /^(schedule_.*|assignments|invitations)\.json$/.test(entry.name)) entry.delete();
    await clearLoginCookies();
    await configSaved();
  });
}

// ───────────────────────── class server ─────────────────────────

/** The server only knows today and forward. Days before that are kept or dropped, depending on the settings. */
async function updateFromServer(mondays: Date[], precise: boolean): Promise<void> {
  const { url, classes, keepHistory } = getConfig();
  const fetched = await fetchClassSchedule(url, classes, precise);
  const byDate = new Map(fetched.map((d) => [dateKey(d.date), d]));
  const today = startOfDayOf(new Date());
  for (const monday of mondays) {
    const stored = (await loadWeek(monday))?.days ?? [];
    const days: Day[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i);
      if (date >= today) {
        days.push({ date, lessons: byDate.get(dateKey(date))?.lessons ?? [] });
      } else if (keepHistory) {
        const old = stored.find((d) => dateKey(d.date) === dateKey(date));
        if (old) days.push(old);
      }
    }
    saveWeek(monday, days);
  }
  if (!keepHistory) forgetWeeksBefore(mondays[0]);
}

function forgetWeeksBefore(monday: Date): void {
  const oldest = weekFileName(monday);
  for (const entry of Paths.document.list()) {
    if (entry instanceof File && /^schedule_.*\.json$/.test(entry.name) && entry.name < oldest)
      entry.delete();
  }
}
