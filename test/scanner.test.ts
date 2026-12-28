import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setDataDir } from "../lib/paths.ts";
import { compareSchedules, schedulesOutdated } from "../lib/scanner.ts";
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
