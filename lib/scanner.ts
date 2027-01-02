import { Lesson, ScheduleError, type Config, type Day } from "./types.ts";
import { decodeRoom, decodeTeacher } from "./decoder.ts";
import {
  fetchRoomWeekText,
  fetchTeacherWeekText,
  getRoomWeek,
  getTeacherWeek,
} from "./api.ts";
import {
  addDays,
  dateKey,
  mondayOf,
  parseIsoDate,
  startOfDayOf,
} from "./times.ts";
import { keepEarlierStart } from "./wake.ts";
import { existsSync, readFileSync, statSync, writeFileSync } from "fs";
import { dataPath } from "./paths.ts";

export async function scanRooms(
  cfg: Config,
  from?: number,
  to?: number,
): Promise<void> {
  from ??= cfg.minRoomId;
  to ??= cfg.maxRoomId;
  const rooms: Record<string, number> = existsSync(dataPath("rooms.json"))
    ? JSON.parse(readFileSync(dataPath("rooms.json"), "utf8"))
    : {};
  for (const room of Object.keys(rooms)) {
    if (rooms[room] > from || rooms[room] < to) delete rooms[room];
  }

  const ids = Array.from(
    { length: Math.max(0, to - from + 1) },
    (_, i) => from + i,
  );

  const names = new Array<string | null | undefined>(ids.length);
  const monday = mondayOf(new Date());

  let nextIndex = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++;

      if (index >= ids.length) return;

      const id = ids[index];
      const text = await fetchRoomWeekText(cfg, id, monday);
      const room = decodeRoom(text);

      if (room) names[index] = room.name;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(20, ids.length) }, () => worker()),
  );

  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (name) rooms[name] = ids[i];
  }

  writeFileSync(dataPath("rooms.json"), JSON.stringify(rooms));
}

export async function scanTeachers(
  cfg: Config,
  from?: number,
  to?: number,
): Promise<void> {
  from ??= cfg.minTeacherId;
  to ??= cfg.maxTeacherId;
  const teachers: Record<string, number> = existsSync(dataPath("teachers.json"))
    ? JSON.parse(readFileSync(dataPath("teachers.json"), "utf8"))
    : {};
  for (const teacher of Object.keys(teachers)) {
    if (teachers[teacher] > from || teachers[teacher] < to)
      delete teachers[teacher];
  }

  const ids = Array.from(
    { length: Math.max(0, to - from + 1) },
    (_, i) => from + i,
  );

  const initials = new Array<string | undefined>(ids.length);
  const monday = mondayOf(new Date());

  let nextIndex = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++;

      if (index >= ids.length) return;

      const id = ids[index];
      const text = await fetchTeacherWeekText(cfg, id, monday);
      const teacher = decodeTeacher(text, id);

      initials[index] = teacher?.initials;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(20, ids.length) }, () => worker()),
  );

  for (let i = 0; i < initials.length; i++) {
    const initial = initials[i];
    if (initial !== undefined) teachers[initial] = ids[i];
  }

  writeFileSync(dataPath("teachers.json"), JSON.stringify(teachers));
}

export async function compileAllSchedules(
  cfg: Config,
  date: Date,
  weeks: number,
  classes?: string[],
  scanRange?: { from: number; to: number },
): Promise<void> {
  if (weeks <= 0)
    throw new ScheduleError("weeks must be a positive whole number.");

  if (!existsSync(dataPath("rooms.json")))
    await scanRooms(cfg, scanRange?.from, scanRange?.to);
  const ids: number[] = Object.values(
    JSON.parse(readFileSync(dataPath("rooms.json"), "utf8")) as Record<
      string,
      number
    >,
  );

  const schedules: Record<string, Record<string, Lesson[]>> = {};
  const firstMonday = mondayOf(date);

  // Create one task for every room-week combination.
  const tasks = Array.from({ length: Math.max(0, weeks) }, (_, w) =>
    addDays(firstMonday, 7 * w),
  ).flatMap((monday) => ids.map((id) => ({ id, monday })));

  // Track lesson signatures to avoid repeatedly searching arrays.
  const seen = new Map<string, Set<string>>();
  // Days where Studie+'s format had changed, so lessons can be missing.
  const guessed = new Set<string>();

  const concurrency = 20;
  let nextTask = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextTask++;

      if (index >= tasks.length) return;

      const { id, monday } = tasks[index];
      const { days } = await getRoomWeek(cfg, id, monday);

      for (const day of days) {
        // Skips any days that has already passed. Today must be kept, since the
        // schedule is recompiled in the morning if it changed overnight.
        if (day.date < startOfDayOf(date)) continue;

        const key = dateKey(day.date);
        if (day.guessed) guessed.add(key);

        for (const lesson of day.lessons) {
          const signature = JSON.stringify([
            lesson.start.getTime(),
            lesson.end.getTime(),
            lesson.subject,
            lesson.level,
          ]);

          for (const cl of lesson.classes) {
            if (classes && !classes.includes(cl)) continue;
            schedules[cl] ??= {};
            schedules[cl][key] ??= [];

            const bucketKey = JSON.stringify([cl, key]);

            let signatures = seen.get(bucketKey);

            if (!signatures) {
              signatures = new Set<string>();
              seen.set(bucketKey, signatures);
            }

            if (signatures.has(signature)) continue;

            signatures.add(signature);
            schedules[cl][key].push(lesson);
          }
        }
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()),
  );

  for (const classes of Object.values(schedules)) {
    for (const lessons of Object.values(classes)) {
      lessons.sort((a, b) => a.start.getTime() - b.start.getTime());
    }
  }

  if (guessed.size > 0 && existsSync(dataPath("allSchedules.json")))
    keepEarlierDays(schedules, JSON.parse(readFileSync(dataPath("allSchedules.json"), "utf8")), guessed, classes);
  writeFileSync(dataPath("allSchedules.json"), JSON.stringify(schedules));
}

type Schedules = Record<string, Record<string, Lesson[]>>;

/** On guessed days, a class keeps the day it had if that starts earlier. The app does the same with a login. */
export function keepEarlierDays(schedules: Schedules, before: Schedules, guessed: Set<string>, classes?: string[]): void {
  for (const [cl, days] of Object.entries(before)) {
    if (classes && !classes.includes(cl)) continue;
    for (const [key, stored] of Object.entries(days)) {
      const date = parseIsoDate(key);
      if (!date || !guessed.has(key)) continue;
      const old: Day = { date, lessons: stored.map((l) => Lesson.fromJSON(l)) };
      const now: Day = { date, lessons: schedules[cl]?.[key] ?? [], guessed: true };
      if (keepEarlierStart(now, old) === old) (schedules[cl] ??= {})[key] = old.lessons;
    }
  }
}

/** They are fetched every day, so this is two failures in a row. */
const OUTDATED_MS = 48 * 3_600_000;

/**
 * Whether the stored schedules are too old to hand out. A day that isn't in them looks like a day without lessons,
 * and then nobody would be woken. Without an answer, the app keeps the schedule it has.
 */
export const schedulesOutdated = (now = Date.now()): boolean =>
  existsSync(dataPath("allSchedules.json")) &&
  now - statSync(dataPath("allSchedules.json")).mtimeMs > OUTDATED_MS;

export function getLocallyStoredSchedules(classes: string[]): Day[] {
  if (!existsSync(dataPath("allSchedules.json")))
    throw new ScheduleError("allSchedules.json has not been generated");
  const allSchedules: Record<string, Record<string, Lesson[]>> = JSON.parse(
    readFileSync(dataPath("allSchedules.json"), "utf8"),
  );

  const week: Day[] = [];

  const seen = new Map<string, Set<string>>();
  for (const cl of classes) {
    for (const date of Object.keys(Object.hasOwn(allSchedules, cl) ? allSchedules[cl] : {})) {
      seen.set(date, seen.get(date) ?? new Set());

      const parsed = parseIsoDate(date);
      if (!parsed)
        throw new ScheduleError(
          "allSchedules.json does not follow the correct date format",
        );

      let index: number = week.findIndex((d) => dateKey(d.date) === date);
      if (index === -1) {
        index = week.length;
        week.push({ date: parsed, lessons: [] });
      }

      for (const lesson of allSchedules[cl][date]) {
        const signature = JSON.stringify([
          lesson.start,
          lesson.end,
          lesson.subject,
          lesson.level,
        ]);
        if (seen.get(date)!.has(signature)) continue;
        seen.get(date)!.add(signature);
        week[index].lessons.push(Lesson.fromJSON(lesson));
      }
    }
  }

  week.sort((a, b) => (a.date > b.date ? 1 : -1));
  for (const day of week)
    day.lessons.sort((a, b) => (a.start >= b.start ? 1 : -1));
  return week;
}

// Everyone who can reach the server can ask for the newest schedule, but Studie+ only has to be asked once a minute.
const SHARE_MS = 60_000;
const shared = new Map<string, Promise<unknown>>();

/** Runs `work`, or gives the answer of the same work if it is running or ended less than a minute ago. */
export function share<T>(key: string, work: () => Promise<T>): Promise<T> {
  const known = shared.get(key);
  if (known) return known as Promise<T>;
  const run = work();
  shared.set(key, run);
  run.then(
    () => setTimeout(() => shared.delete(key), SHARE_MS).unref(),
    () => shared.delete(key),
  );
  return run;
}

/** All schedules for this week and the next. */
export const compileCurrentSchedules = (cfg: Config): Promise<void> =>
  share("all", () => compileAllSchedules(cfg, new Date(), 2));

export async function updateSchedule(cfg: Config, classes: string[]) {
  const current = getLocallyStoredSchedules(classes);
  // Also a week that had no lessons, because it can have got some.
  const monday = mondayOf(new Date());
  const mondays = [monday, addDays(monday, 7)];
  const teacherMap: Record<string, number> = existsSync(
    dataPath("teachers.json"),
  )
    ? JSON.parse(readFileSync(dataPath("teachers.json"), "utf8"))
    : {};
  const teachers = new Set(
    current.flatMap((day) =>
      day.lessons.flatMap((lesson) =>
        lesson.teachers.map((teacher) => teacherMap[teacher]),
      ),
    ).filter((id) => id !== undefined),
  );
  const updated = Object.values(
    (
      await Promise.all(
        mondays.map(async (monday) =>
          (
            await Promise.all(
              [...teachers].map(async (teacher) =>
                (
                  await share(`${teacher} ${dateKey(monday)}`, () =>
                    getTeacherWeek(cfg, teacher, monday),
                  )
                ).days.map(
                  (day) => ({
                    ...day,
                    lessons: day.lessons.filter((lesson) =>
                      lesson.classes.some((cl) => classes.includes(cl)),
                    ),
                  }),
                ),
              ),
            )
          ).flat(),
        ),
      )
    )
      .flat()
      .filter((day) => day.lessons.length > 0)
      .reduce<Record<string, Day>>((acc, day) => {
        const key = dateKey(day.date);
        if (acc[key]) {
          acc[key].lessons.push(...day.lessons);
        } else {
          acc[key] = { ...day, lessons: [...day.lessons] };
        }
        return acc;
      }, {}),
  )
    .map((day) => ({
      ...day,
      lessons: day.lessons.sort(
        (a, b) => a.start.getTime() - b.start.getTime(),
      ),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime()) as Day[];

  const today = startOfDayOf(new Date());

  if (
    !schedulesOutdated() &&
    compareSchedules(
      current.filter((day) => today <= day.date),
      updated.filter((day) => today <= day.date),
    )
  )
    return current;
  await compileCurrentSchedules(cfg);
  return getLocallyStoredSchedules(classes);
}

/** Whether both have the same lessons at the same times. A lesson with two teachers can be in one of them twice. */
export function compareSchedules(a: Day[], b: Day[]): boolean {
  const keys = (days: Day[]) =>
    [
      ...new Set(
        days.flatMap((day) =>
          day.lessons.map((l) => `${l.start.getTime()} ${l.end.getTime()} ${l.eventId}`),
        ),
      ),
    ].sort().join();
  return keys(a) === keys(b);
}

/** Checks if the input is a valid teacher. */
export function isTeacher(
  input: string | number,
  valid?: Record<string, number>,
): number | null {
  if (!valid && !existsSync(dataPath("teachers.json")))
    throw new ScheduleError("No valid teachers where provided");

  valid ??= JSON.parse(
    readFileSync(dataPath("teachers.json"), "utf8"),
  ) as Record<string, number>;
  if (typeof input === "string") {
    if (Object.hasOwn(valid, input)) return valid[input];
    if (!/^\d+$/.test(input)) return null;
    input = Number(input);
  }
  for (const id of Object.values(valid)) if (id === input) return id;
  return null;
}

/** Checks if the input is a valid room. */
export function isRoom(
  input: string | number,
  valid?: Record<string, number>,
): number | null {
  if (!valid && !existsSync(dataPath("rooms.json")))
    throw new ScheduleError("No valid rooms where provided");

  valid ??= JSON.parse(readFileSync(dataPath("rooms.json"), "utf8")) as Record<
    string,
    number
  >;
  if (typeof input === "string") {
    if (Object.hasOwn(valid, input)) return valid[input];
    if (!/^\d+$/.test(input)) return null;
    input = Number(input);
  }
  for (const id of Object.values(valid)) if (id === input) return id;
  return null;
}
