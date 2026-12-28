import assert from "node:assert/strict";
import { test } from "node:test";
import { dayFromJSON, Lesson, type Day } from "../lib/types.ts";
import { addDays, dateKey, dateToHhmm } from "../lib/times.ts";
import {
  assignmentsDue,
  defaultDay,
  ignoreReason,
  isOutdated,
  keepEarlierStart,
  lessonKey,
  placeLessons,
  planAssignmentChecks,
  planChecks,
  planHomework,
  planWakes,
  specialCaseFor,
  wakeTimeFor,
  type PlannedCheck,
  type PlanTexts,
  type WakeSettings,
} from "../lib/wake.ts";

const settings = (patch: Partial<WakeSettings> = {}): WakeSettings => ({
  enabled: true,
  ignored: { rooms: ["Virtuelt"], subjects: [], teachers: [] },
  skippedLessons: [],
  prep: 45,
  base: 30,
  conditionalOffset: {},
  ...patch,
});

const texts: PlanTexts = {
  lesson: "Lesson",
  dayLabel: dateKey,
  homeworkFor: (d, from) => `Homework for ${dateKey(d)}, on ${dateKey(from)}`,
  noHomeworkFor: (d) => `No homework for ${dateKey(d)}`,
};

const night = { from: "23:00", to: "07:00" };

const monday = new Date(2026, 11, 7);

function lesson(day: number, from: string, to: string, patch: Partial<Lesson> = {}): Lesson {
  const at = (t: string) => {
    const d = addDays(monday, day);
    const [h, m] = t.split(":").map(Number);
    d.setHours(h, m);
    return d;
  };
  return Object.assign(new Lesson(at(from), at(to)), {
    subject: "Biologi", level: "B", rooms: ["D2221"], teachers: ["lsv"], ...patch,
  });
}

/** Two whole weeks with the given lessons in them. */
const weeks = (...lessons: Lesson[]): Day[] =>
  Array.from({ length: 14 }, (_, i) => {
    const date = addDays(monday, i);
    return { date, lessons: lessons.filter((l) => dateKey(l.start) === dateKey(date)) };
  });

const hm = (ms: number) => dateToHhmm(new Date(ms));
const at = (day: number, h: number, m = 0) =>
  new Date(2026, 11, 7 + day, h, m);

test("a day that was read with doubt never starts later than was known", () => {
  const day = (hour: number, guessed = false) => ({
    date: new Date(2026, 11, 7), guessed,
    lessons: [new Lesson(new Date(2026, 11, 7, hour), new Date(2026, 11, 7, hour + 1))],
  });
  const empty = { date: new Date(2026, 11, 7), guessed: true, lessons: [] };
  assert.equal(keepEarlierStart(day(10, true), day(8)).lessons[0].start.getHours(), 8);
  assert.equal(keepEarlierStart(day(8, true), day(10)).lessons[0].start.getHours(), 8);
  assert.equal(keepEarlierStart(empty, day(8)).lessons.length, 1);
  // Without doubt, the new one is right.
  assert.equal(keepEarlierStart(day(10), day(8)).lessons[0].start.getHours(), 10);
  assert.equal(keepEarlierStart(day(10, true), undefined).lessons[0].start.getHours(), 10);
});

test("wakes you getting-ready time plus travel time before the first lesson", () => {
  const plan = planWakes(weeks(lesson(1, "09:35", "10:35"), lesson(1, "08:15", "09:15")), settings(), texts, at(0, 20));
  assert.equal(plan.length, 1);
  assert.equal(plan[0].date, "2026-12-08");
  assert.equal(hm(plan[0].at), "07:00");
  assert.equal(plan[0].text, "08:15 · D2221 · lsv");
});

test("skipped and ignored lessons don't count", () => {
  const first = lesson(1, "08:15", "09:15");
  const virtual = lesson(1, "09:35", "10:35", { rooms: ["virtuelt"] });
  const third = lesson(1, "10:45", "11:45");
  const s = settings({ skippedLessons: [lessonKey(first)] });
  assert.equal(ignoreReason(first, s), "skip");
  assert.equal(ignoreReason(virtual, s), "rule");
  assert.equal(hm(planWakes(weeks(first, virtual, third), s, texts, at(0, 20))[0].at), "09:30");
});

test("a lesson that is only partly virtual still counts", () => {
  assert.equal(ignoreReason(lesson(1, "08:15", "09:15", { rooms: ["D1", "Virtuelt"] }), settings()), null);
  assert.equal(ignoreReason(lesson(1, "08:15", "09:15", { rooms: [] }), settings()), null);
});

test("no alarms when turned off, without lessons, or once the first lesson has begun", () => {
  const days = weeks(lesson(1, "08:15", "09:15"));
  assert.equal(planWakes(days, settings({ enabled: false }), texts, at(0, 20)).length, 0);
  assert.equal(planWakes(weeks(), settings(), texts, at(0, 20)).length, 0);
  assert.equal(planWakes(days, settings(), texts, at(1, 8, 30)).length, 0);
  // Already past the wake-up time but not the lesson: kept, so a late change can still ring.
  assert.equal(planWakes(days, settings(), texts, at(1, 7, 30)).length, 1);
});

test("special cases: exact beats range, narrow beats wide", () => {
  const cases = { "08:00-10:00": "before:90", "08:00-09:00": "at:06:30", "08:15": "before:50" };
  assert.equal(specialCaseFor("08:15", cases), "before:50");
  assert.equal(specialCaseFor("08:30", cases), "at:06:30");
  assert.equal(specialCaseFor("09:35", cases), "before:90");
  assert.equal(specialCaseFor("12:15", cases), null);
  const s = settings({ conditionalOffset: cases });
  assert.equal(dateToHhmm(wakeTimeFor(at(1, 8, 30), s)), "06:30");
  assert.equal(dateToHhmm(wakeTimeFor(at(1, 9, 35), s)), "08:05");
  // "Wake at 09:00" for a lesson at 08:00 is a mistake, so the normal time is used.
  assert.equal(dateToHhmm(wakeTimeFor(at(1, 8), settings({ conditionalOffset: { "08:00": "at:09:00" } }))), "06:45");
});

test("the schedule opens on the current or next lesson's day", () => {
  const days = weeks(lesson(0, "08:15", "09:15"), lesson(0, "14:30", "15:30"), lesson(7, "08:15", "09:15"));
  assert.equal(dateKey(defaultDay(days, settings(), at(0, 15))), "2026-12-07");
  assert.equal(dateKey(defaultDay(days, settings(), at(0, 15, 30))), "2026-12-14");
  assert.equal(dateKey(defaultDay(days, settings(), at(9, 10))), "2026-12-16");
});

test("homework comes after the last lesson and is about the next school day", () => {
  const days = weeks(
    lesson(4, "08:15", "09:15"), lesson(4, "13:25", "14:25"),
    lesson(7, "08:15", "09:15", { homework: "Læs\nkap. 1" }),
    lesson(7, "09:35", "10:35", { homework: "Læs\nkap. 1" }),
  );
  const h = { target: "next" as const, whenNone: false };
  const [n, ...rest] = planHomework(days, settings(), h, texts, at(4, 10));
  assert.equal(rest.length, 0);
  assert.equal(hm(n.at), "14:25");
  assert.equal(n.title, "Homework for 2026-12-14, on 2026-12-11");
  assert.equal(n.text, "Biologi B: Læs kap. 1");
  assert.equal(planHomework(days, settings(), { ...h, target: "tomorrow" }, texts, at(4, 10)).length, 0);
  assert.equal(planHomework(days, settings(), { target: "tomorrow", whenNone: true }, texts, at(4, 10))[0].title, "No homework for 2026-12-12");
});

test("the schedule is checked before waking, before the homework notification and at the chosen times", () => {
  const days = weeks(lesson(1, "08:15", "09:15"));
  const s = settings();
  const now = at(0, 17);
  const base = { times: ["16:00"], interval: "03:00", checkBefore: 60, lastCheck: 5 };
  const checks = planChecks(days, s, planWakes(days, s, texts, now), { ...base, mode: "times" }, true, null, now);
  assert.deepEqual(checks.slice(0, 4).map((c) => [c.reason, hm(c.at)]), [["wake", "06:00"], ["wake", "06:55"], ["homework", "09:12"], ["routine", "16:00"]]);
  const late = planChecks(days, s, planWakes(days, s, texts, now), { ...base, mode: "times", checkBefore: 0 }, false, null, now);
  assert.equal(hm(late.filter((c) => c.reason === "wake")[0].at), "06:55");
  const every = planChecks([], s, [], { ...base, mode: "interval" }, true, at(0, 16), now);
  assert.equal(hm(every[0].at), "19:00");
});

test("overlapping lessons are placed side by side", () => {
  const p = placeLessons([
    lesson(1, "08:00", "10:00"), lesson(1, "08:30", "09:00"), lesson(1, "09:00", "10:30"), lesson(1, "10:30", "11:00"),
  ]);
  assert.deepEqual(p.map((x) => [x.cluster, x.lane, x.lanes]), [[0, 0, 2], [0, 1, 2], [0, 1, 2], [1, 0, 1]]);
});

test("a day keeps its date when it was written in another time zone", () => {
  const midnight = Date.parse("2026-12-23T00:00:00Z") + new Date(2026, 11, 23).getTimezoneOffset() * 60_000;
  for (const hours of [-6, -1, 0, 1, 6]) {
    const date = new Date(midnight + hours * 3_600_000).toISOString();
    assert.equal(dateKey(dayFromJSON({ date, lessons: [] }).date), "2026-12-23");
  }
});

test("a lesson keeps its time when it was written in another time zone", () => {
  const midnight = Date.parse("2026-12-23T00:00:00Z") + new Date(2026, 11, 23).getTimezoneOffset() * 60_000;
  for (const hours of [-6, -1, 0, 1, 6]) {
    const time = (h: number) => new Date(midnight + (hours + h) * 3_600_000).toISOString();
    const [l] = dayFromJSON({ date: time(0), lessons: [{ start: time(8.25), end: time(9.25) }] }).lessons;
    assert.deepEqual([dateKey(l.start), dateToHhmm(l.start), dateToHhmm(l.end)], ["2026-12-23", "08:15", "09:15"]);
  }
});

test("an entry for the whole day doesn't wake anyone at midnight", () => {
  const allDay = lesson(1, "00:00", "23:59", { subject: "Projektuge" });
  assert.equal(planWakes(weeks(allDay), settings(), texts, at(0, 20)).length, 0);
  assert.equal(hm(planWakes(weeks(allDay, lesson(1, "08:15", "09:15")), settings(), texts, at(0, 20))[0].at), "07:00");
});

test("there is always a next check, also in a long holiday without chosen times", () => {
  const c = { mode: "times" as const, times: [], interval: "03:00", checkBefore: 60, lastCheck: 5 };
  const now = at(0, 17);
  const checks = planChecks(weeks(), settings(), [], c, true, null, now);
  assert.deepEqual(checks.map((x) => dateKey(new Date(x.at))), Array.from({ length: 13 }, (_, i) => dateKey(addDays(monday, i + 1))));
  // Skipping a day drops the checks before its alarm, so those don't count.
  const days = weeks(lesson(1, "08:15", "09:15"));
  const withLesson = planChecks(days, settings(), planWakes(days, settings(), texts, now), c, false, null, now);
  assert.ok(withLesson.some((x) => x.date === null && dateKey(new Date(x.at)) === "2026-12-08"));
});

test("a schedule is out of date after two days of failed checks, or when tomorrow is missing", () => {
  assert.equal(isOutdated(weeks(), at(0, 16), at(1, 16)), false);
  assert.equal(isOutdated(weeks(), at(0, 16), at(2, 16)), true);
  assert.equal(isOutdated(weeks(), at(13, 10), at(13, 16)), true);
  assert.equal(isOutdated([], null, at(0, 16)), true);
});

test("assignments are checked on their own, but not at night", () => {
  const at = (day: number, h: number, m = 0) => new Date(2026, 11, 7 + day, h, m);
  const shown = (checks: { at: number }[]) => checks.map((c) => `${dateKey(new Date(c.at)).slice(8)} ${dateToHhmm(new Date(c.at))}`);
  const c = { mode: "interval" as const, times: ["12:00"], interval: "02:00", atNight: false };
  const plan = (patch = {}, others: PlannedCheck[] = [], n = night) =>
    shown(planAssignmentChecks({ ...c, ...patch }, n, others, at(0, 18, 30), at(0, 19))).slice(0, 4);
  assert.deepEqual(plan(), ["07 20:30", "07 22:30", "08 07:00", "08 08:30"]);
  assert.deepEqual(plan({ atNight: true }), ["07 20:30", "07 22:30", "08 00:30", "08 02:30"]);
  assert.deepEqual(plan({ mode: "times", times: ["23:30"] }).slice(0, 2), ["07 23:30", "08 23:30"]);
  assert.deepEqual(plan({}, [], { from: "20:00", to: "21:15" }), ["07 21:15", "07 22:30", "08 00:30", "08 02:30"]);
  // A check of the schedule at almost the same time does both.
  assert.equal(plan({}, [{ at: at(0, 20, 35).getTime(), reason: "wake", date: "2026-12-07" }])[0], "07 22:30");
});

test("a check of the schedule only includes the assignments when it is about time", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 7, h, m);
  const c = { mode: "interval" as const, times: [], interval: "02:00", atNight: false };
  assert.equal(assignmentsDue(c, night, null, at(12)), true);
  assert.equal(assignmentsDue(c, night, at(12), at(13)), false);
  assert.equal(assignmentsDue(c, night, at(12), at(13, 55)), true);
  assert.equal(assignmentsDue(c, night, at(12), at(18)), true);
  assert.equal(assignmentsDue(c, night, at(22), new Date(2026, 11, 8, 5)), false);
});
