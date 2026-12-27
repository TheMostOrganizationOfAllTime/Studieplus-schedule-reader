import assert from "node:assert/strict";
import { test } from "node:test";
import type { Assignment } from "../lib/assignments.ts";
import { announceAt, newlyEvaluated, planDeadlines, type DeadlineSettings } from "../lib/deadlines.ts";

const settings = (patch: Partial<DeadlineSettings> = {}): DeadlineSettings => ({
  before: 48, earlier: false, perHour: 12, latest: "20:00", earliest: "07:00", ...patch,
});

const assignment = (patch: Partial<Assignment>): Assignment => ({
  id: 1, assignmentId: 1, title: "Essay", subject: "Dansk A", className: "", teacher: "", unit: "", description: "",
  deadline: new Date(2027, 0, 20, 12), closesAt: null, handedInAt: null, status: "open", evaluation: "none",
  isGroup: false, studentTime: 0, feedback: null, folders: { task: 0, own: 0, corrected: 0 }, ...patch,
});

const feedback = (grade: string) => ({ grade, comment: "", by: "", at: null });

test("announces a deadline the chosen time before", () => {
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 12), 6, settings()), new Date(2027, 0, 18, 12));
});

test("more student time gives an earlier notification, but only if chosen", () => {
  const deadline = new Date(2027, 0, 20, 12);
  const s = settings({ earlier: true });
  assert.deepEqual(announceAt(deadline, 0, s), new Date(2027, 0, 18, 12));
  assert.deepEqual(announceAt(deadline, 6, s), new Date(2027, 0, 15, 12));
});

test("never announces at night, but the evening before", () => {
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 23, 59), 0, settings()), new Date(2027, 0, 18, 20));
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 8), 0, settings({ before: 3 })), new Date(2027, 0, 19, 20));
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 20), 0, settings()), new Date(2027, 0, 18, 20));
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 7), 0, settings()), new Date(2027, 0, 18, 7));
  const late = settings({ latest: "01:00", earliest: "09:00" });
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 8), 0, late), new Date(2027, 0, 18, 1));
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 0, 30), 0, late), new Date(2027, 0, 18, 0, 30));
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 3), 0, settings({ earliest: "20:00" })), new Date(2027, 0, 18, 3));
});

test("only plans deadlines that are ahead and not handed in", () => {
  const now = new Date(2027, 0, 10);
  const planned = planDeadlines(
    [
      assignment({ id: 1, deadline: new Date(2027, 0, 25) }),
      assignment({ id: 2 }),
      assignment({ id: 3, status: "handedIn" }),
      assignment({ id: 4, deadline: new Date(2027, 0, 9) }),
      assignment({ id: 5, deadline: null }),
    ],
    settings(),
    now,
  );
  assert.deepEqual(planned.map((d) => d.assignment.id), [2, 1]);
});

test("notices what has been evaluated since last time", () => {
  const before = [
    assignment({ id: 1, status: "handedIn" }),
    assignment({ id: 2, status: "evaluated", feedback: feedback("7") }),
    assignment({ id: 3, status: "evaluated", feedback: feedback("7") }),
    assignment({ id: 4 }),
  ];
  const after = [
    assignment({ id: 1, status: "evaluated", feedback: feedback("10") }),
    assignment({ id: 2, status: "evaluated", feedback: feedback("7") }),
    assignment({ id: 3, status: "evaluated", feedback: feedback("10") }),
    assignment({ id: 4, status: "handedIn" }),
    assignment({ id: 5, status: "evaluated", feedback: feedback("4") }),
  ];
  assert.deepEqual(newlyEvaluated(before, after).map((a) => a.id), [1, 3]);
});
