import assert from "node:assert/strict";
import { test } from "node:test";
import type { Assignment } from "../lib/assignments.ts";
import { announceAt, newlyEvaluated, planDeadlines, type DeadlineSettings } from "../lib/deadlines.ts";

const settings = (patch: Partial<DeadlineSettings> = {}): DeadlineSettings => ({
  before: 48, earlier: false, perHour: 12, beforeNight: 3, ...patch,
});

const night = { from: "23:00", to: "07:00" };

const assignment = (patch: Partial<Assignment>): Assignment => ({
  id: 1, assignmentId: 1, title: "Essay", subject: "Dansk A", className: "", teacher: "", unit: "", description: "",
  deadline: new Date(2027, 0, 20, 12), closesAt: null, handedInAt: null, status: "open", evaluation: "none",
  isGroup: false, studentTime: 0, feedback: null, folders: { task: 0, own: 0, corrected: 0 }, ...patch,
});

const feedback = (grade: string) => ({ grade, comment: "", by: "", at: null });

test("announces a deadline the chosen time before", () => {
  assert.deepEqual(announceAt(new Date(2027, 0, 20, 12), 6, settings(), night), new Date(2027, 0, 18, 12));
});

test("more student time gives an earlier notification, but only if chosen", () => {
  const deadline = new Date(2027, 0, 20, 12);
  const s = settings({ earlier: true });
  assert.deepEqual(announceAt(deadline, 0, s, night), new Date(2027, 0, 18, 12));
  assert.deepEqual(announceAt(deadline, 6, s, night), new Date(2027, 0, 15, 12));
});

test("what would come late or at night comes some hours before the night", () => {
  const at = (deadline: Date, patch = {}, n = night) => announceAt(deadline, 0, settings(patch), n);
  assert.deepEqual(at(new Date(2027, 0, 20, 23, 59)), new Date(2027, 0, 18, 20));
  assert.deepEqual(at(new Date(2027, 0, 20, 8), { before: 3 }), new Date(2027, 0, 19, 20));
  assert.deepEqual(at(new Date(2027, 0, 20, 23, 59), { beforeNight: 0 }), new Date(2027, 0, 18, 23));
  assert.deepEqual(at(new Date(2027, 0, 20, 21, 30)), new Date(2027, 0, 18, 20));
  assert.deepEqual(at(new Date(2027, 0, 20, 19, 59)), new Date(2027, 0, 18, 19, 59));
  assert.deepEqual(at(new Date(2027, 0, 20, 7)), new Date(2027, 0, 18, 7));
  // For those who go to bed after midnight.
  const late = { from: "01:00", to: "09:00" };
  assert.deepEqual(at(new Date(2027, 0, 20, 8), {}, late), new Date(2027, 0, 17, 22));
  assert.deepEqual(at(new Date(2027, 0, 20, 0, 30), {}, late), new Date(2027, 0, 17, 22));
  assert.deepEqual(at(new Date(2027, 0, 20, 8), {}, { from: "02:00", to: "09:00" }), new Date(2027, 0, 17, 23));
  assert.deepEqual(at(new Date(2027, 0, 20, 3), {}, { from: "07:00", to: "07:00" }), new Date(2027, 0, 18, 3));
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
    night,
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
