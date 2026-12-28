import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setDataDir } from "../lib/paths.ts";
import { compareSchedules, keepEarlierDays, schedulesOutdated } from "../lib/scanner.ts";
import { Lesson, type Day } from "../lib/types.ts";

const day = (...lessons: [hour: number, id: number][]): Day => ({
  date: new Date(2026, 11, 8),
  lessons: lessons.map(([hour, id]) =>
    Object.assign(new Lesson(new Date(2026, 11, 8, hour), new Date(2026, 11, 8, hour + 1)), { eventId: id })),
});

test("a lesson that is moved within its day is noticed", () => {
  assert.equal(compareSchedules([day([10, 1], [12, 2])], [day([10, 1], [12, 2])]), true);
  assert.equal(compareSchedules([day([10, 1], [12, 2])], [day([8, 1], [12, 2])]), false);
  assert.equal(compareSchedules([day([10, 1])], [day([10, 1], [12, 2])]), false);
  // One with two teachers is found twice.
  assert.equal(compareSchedules([day([10, 1])], [day([10, 1], [10, 1])]), true);
});

test("schedules that couldn't be fetched for days aren't handed out", () => {
  const dir = mkdtempSync(join(tmpdir(), "studieplus-"));
  try {
    setDataDir(dir);
    assert.equal(schedulesOutdated(), false);
    const path = join(dir, "allSchedules.json");
    writeFileSync(path, "{}");
    assert.equal(schedulesOutdated(), false);
    const old = new Date(Date.now() - 3 * 86_400_000);
    utimesSync(path, old, old);
    assert.equal(schedulesOutdated(), true);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a class isn't woken later because its lessons had to be guessed", () => {
  const lessons = (...hours: number[]) => day(...hours.map((h): [number, number] => [h, h])).lessons;
  const stored = JSON.parse(JSON.stringify({
    a: { "2026-12-08": lessons(8, 10), "2026-12-09": lessons(8) },
    b: { "2026-12-08": lessons(9) },
    c: { "2026-12-08": lessons(10) },
  }));
  const now = { a: { "2026-12-08": lessons(10) }, c: { "2026-12-08": lessons(8) } };
  keepEarlierDays(now, stored, new Set(["2026-12-08"]));
  const hours = (l: Lesson[] | undefined) => l?.map((x) => x.start.getHours());
  const result: Record<string, Record<string, Lesson[]>> = now;
  assert.deepEqual(hours(result.a["2026-12-08"]), [8, 10]);
  assert.deepEqual(hours(result.b["2026-12-08"]), [9]);
  assert.deepEqual(hours(result.c["2026-12-08"]), [8]);
  // That day was read exactly, so it really has no lessons.
  assert.equal(result.a["2026-12-09"], undefined);
});
