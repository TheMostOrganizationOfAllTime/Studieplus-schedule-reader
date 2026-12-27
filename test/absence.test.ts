import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { getAbsenceDay, registerAbsence, removeAbsence, type Absence } from "../lib/absence.ts";
import { GwtObject, GwtWriter, typeName, type GwtValue } from "../lib/gwt.ts";
import { RefusedError } from "../lib/program.ts";
import type { Config } from "../lib/types.ts";

const cfg = { instnr: "1", utoken: "token", permutation: "", strongName: "" } as Config;

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

/** Answers the calls one by one, and returns what was sent. */
function studie(...answers: string[]): string[] {
  const bodies: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    bodies.push(String(init.body ?? ""));
    const answer = answers.shift();
    assert.ok(answer !== undefined, `unexpected call: ${init.body ?? url}`);
    return new Response(answer);
  }) as typeof fetch;
  return bodies;
}

const ok = (value: GwtValue) => new GwtWriter().object(value).toResponse();
const o = (type: string, fields: Record<string, GwtValue> = {}) => new GwtObject(typeName(type), fields);
const list = (...items: GwtValue[]) => new GwtObject(typeName("ArrayList"), {}, items);
const map = (...items: GwtValue[]) => new GwtObject(typeName("HashMap"), {}, items);
const integer = (value: number) => o("Integer", { value });
const time = (day: number, hour: number, minute: number) =>
  o("UDate", { marker: "UDate:", year: 126, month: 11, day, hour, minute, second: 0 });

const type = (id: number, name: string, own: Record<string, GwtValue> = {}) => [
  integer(id),
  o("Aarstyp", { id: integer(id), name, usableBy: 1, inactive: false, kind: o("Aarstyp$AarsagsType", { ordinal: 3 }), ...own }),
];
const TYPES = [
  type(2, "Union"),
  type(1, "Excursion", { usableBy: 2 }),
  type(3, "Only in upper secondary", { usableBy: 4 }),
  type(4, "Old", { inactive: true }),
  type(5, "Ill", { kind: o("Aarstyp$AarsagsType", { ordinal: 1 }) }),
  type(6, "*Fritekst*"),
].flat();

const frava = (id: number, day: number, status = 0) =>
  o("Frava", {
    id, type: integer(2), student: integer(42), changedAt: time(1, 12, 0), f5: "-", f6: "Frava",
    from: time(day, 7, 30), to: time(day, 16, 0), status: o("Frava$Status", { ordinal: status }),
  });

const schedule = (...absences: GwtObject[]) =>
  ok(o("PersSkemaData", {
    reasonTypes: map(...TYPES),
    absences: map(integer(42), list(...absences)),
    students: map(integer(42), o("Skemaelev", { id: integer(42), firstName: "Stu", lastName: "Dent" })),
  }));
const upperSecondary = (value: boolean) => ok(o("Boolean", { value }));

const MONDAY = new Date(2026, 11, 7);
const names = (values: { name: string }[]) => values.map((v) => v.name);

test("offers the reasons that the student can use", async () => {
  studie(schedule(), upperSecondary(false));
  const day = await getAbsenceDay(cfg, MONDAY);
  assert.equal(day.studentId, 42);
  assert.deepEqual(names(day.reasons), ["Excursion", "Union"]);
  assert.deepEqual(day.registered, []);
  assert.deepEqual([day.from, day.to], [new Date(2026, 11, 7, 7, 30), new Date(2026, 11, 7, 16, 0)]);

  studie(schedule(), upperSecondary(true));
  assert.deepEqual(names((await getAbsenceDay(cfg, MONDAY)).reasons), ["Only in upper secondary", "Union"]);
});

test("knows what is already registered that day", async () => {
  studie(schedule(frava(77, 7), frava(78, 8)), upperSecondary(false));
  const { registered } = await getAbsenceDay(cfg, MONDAY);
  assert.deepEqual(registered.map((a) => [a.id, a.reasonId, a.name]), [[77, 2, "Union"]]);
});

test("registers a reason for the whole day", async () => {
  const bodies = studie(schedule(), upperSecondary(false), ok(list(frava(79, 7, 12))));
  const day = await getAbsenceDay(cfg, MONDAY);
  const made = await registerAbsence(cfg, day, day.reasons[1]);
  assert.deepEqual(made, { id: 79, reasonId: 2, name: "Union", from: day.from, to: day.to });
  // id -1 means new, and is followed by the student
  assert.match(bodies[2], /\|sletIndsetEgenFrava\|java\.util\.List\|/);
  assert.match(bodies[2], /\|2\|-1\|\d+\|42\|/);
  assert.match(bodies[2], /\|126\|11\|7\|16\|0\|0\|.*\|126\|11\|7\|7\|30\|0\|\d+\|1\|0\|$/);
});

test("says so when Studie+ doesn't register it", async () => {
  studie(schedule(), upperSecondary(false), ok(list(frava(-1, 7, 3))));
  const day = await getAbsenceDay(cfg, MONDAY);
  await assert.rejects(registerAbsence(cfg, day, day.reasons[1]), RefusedError);
});

test("takes a reason back, unless it is already gone", async () => {
  const absence: Absence = {
    id: 77, reasonId: 2, name: "Union", from: new Date(2026, 11, 7, 7, 30), to: new Date(2026, 11, 7, 16, 0),
  };
  const bodies = studie(schedule(frava(77, 7)), upperSecondary(false), ok(list(frava(77, 7, 14))));
  await removeAbsence(cfg, absence);
  assert.match(bodies[2], /\|2\|77\|\d+\|42\|.*\|\d+\|2\|0\|$/);

  assert.equal((studie(schedule(frava(78, 7)), upperSecondary(false)), await removeAbsence(cfg, absence)), undefined);
});
