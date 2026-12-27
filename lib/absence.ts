// Giving a reason for absence ("fraværsårsag") for a whole day, like the menu above a day in Studie+'s schedule.
// Platform-neutral, like apiCore.ts. Only possible with a personal login, so the class server doesn't use it.

import { buildBody, HOST, post } from "./apiCore.ts";
import { parseSchedule } from "./decoder.ts";
import { GwtObject, GwtReader, typeName, type GwtValue } from "./gwt.ts";
import { connect, RefusedError } from "./program.ts";
import { addDays, dateKey, startOfDayOf } from "./times.ts";
import type { Config } from "./types.ts";

const BASE = `${HOST}/skema/skema/`;
const call = connect({
  base: BASE,
  serviceBase: BASE,
  script: "skema.nocache.js",
  services: {
    skemaservice: "dk.uddata.services.interfaces.SkemaService",
    fravaservice: "dk.uddata.gwt.skema.shared.service.FravaService",
  },
  version: {
    permutation: "F8D5F1C0E171C7912A6467DF169D4A37",
    strongNames: {
      skemaservice: "C866CFA55BE479B0FF46F6EEC155CF08",
      fravaservice: "6405B87318F2E0EFD35758CDA36C96C2",
    },
  },
});

export interface AbsenceReason {
  id: number;
  /** In Studie+'s words, like "Elevråd". */
  name: string;
}

/** A reason that is registered in Studie+. */
export interface Absence {
  id: number;
  reasonId: number;
  /** The name of the reason, or what was written instead. */
  name: string;
  from: Date;
  to: Date;
}

/** What Studie+ knows about being absent on one day. */
export interface AbsenceDay {
  studentId: number;
  /** The reasons the student can choose between, by name. */
  reasons: AbsenceReason[];
  registered: Absence[];
  /** What Studie+ itself counts as the whole day. */
  from: Date;
  to: Date;
}

/** Aarstyp.AarsagsType: the kind behind "Insert reason for absence". The others are for illness, exemptions and so on. */
const KIND_REASON = 3;
/** Aarstyp.usableBy */
const EVERYONE = 1;
const NOT_UPPER_SECONDARY = 2;
const UPPER_SECONDARY = 4;

/** Frava.Status: what is asked for, and the answers that mean it was done. */
const CREATE = 1;
const DELETE = 2;
const CREATED = 12;
const DELETED = 14;

// The whole day is at least 7:30 to 16:00, and longer if there are lessons outside of that.
const DAY_STARTS = [7, 30] as const;
const DAY_ENDS = [16, 0] as const;

// ───────────────────────── to and from Studie+'s objects ─────────────────────────

const obj = (v: GwtValue | undefined): GwtObject | null => (v instanceof GwtObject ? v : null);
const num = (v: GwtValue | undefined): number =>
  typeof v === "number" ? v : typeof obj(v)?.fields.value === "number" ? (obj(v)!.fields.value as number) : 0;
const ordinal = (v: GwtValue | undefined): number => num(obj(v)?.fields.ordinal);
const str = (v: GwtValue | undefined): string => (typeof v === "string" ? v.trim() : "");
/** The values of a map. Its items are key, value, key, value... */
const valuesOf = (v: GwtValue | undefined): GwtObject[] =>
  obj(v)?.items.filter((item, i): item is GwtObject => i % 2 === 1 && item instanceof GwtObject) ?? [];

function toDate(v: GwtValue | undefined): Date {
  const f = obj(v)?.fields ?? {};
  return new Date(1900 + num(f.year), num(f.month), num(f.day), num(f.hour), num(f.minute), num(f.second));
}
const fromDate = (d: Date) =>
  new GwtObject(typeName("UDate"), {
    marker: "UDate:",
    year: d.getFullYear() - 1900, month: d.getMonth(), day: d.getDate(),
    hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(),
  });
const integer = (value: number) => new GwtObject(typeName("Integer"), { value });

function toAbsence(o: GwtObject, types: GwtObject[]): Absence {
  const reasonId = num(o.fields.type);
  return {
    id: num(o.fields.id),
    reasonId,
    name: str(o.fields.text) || str(types.find((t) => num(t.fields.id) === reasonId)?.fields.name),
    from: toDate(o.fields.from),
    to: toDate(o.fields.to),
  };
}

const toFrava = (studentId: number, a: Omit<Absence, "name">, status: number) =>
  new GwtObject(typeName("Frava"), {
    type: integer(a.reasonId),
    id: a.id,
    student: integer(studentId),
    changedAt: fromDate(new Date()),
    f5: "-",
    f6: "Frava",
    to: fromDate(a.to),
    from: fromDate(a.from),
    status: new GwtObject(typeName("Frava$Status"), { ordinal: status }),
    text: null,
  });

// ───────────────────────── reading ─────────────────────────

export async function getAbsenceDay(cfg: Config, day: Date): Promise<AbsenceDay> {
  const date = startOfDayOf(day);
  const answer = await post(cfg, buildBody(cfg, date, date));
  const lessons = parseSchedule(answer).find((d) => dateKey(d.date) === dateKey(date))?.lessons ?? [];
  const schedule = new GwtReader(answer.slice(4)).object()?.fields;
  const studentId = num(valuesOf(schedule?.students)[0]?.fields.id);
  if (!studentId) throw new RefusedError("");

  const upperSecondary =
    (await call(cfg, "skemaservice", "isGymnasieelev", [typeName("Integer"), typeName("UDate")], (w) =>
      w.object(integer(studentId)).object(fromDate(date)),
    )).object()?.fields.value === true;

  const types = valuesOf(schedule?.reasonTypes);
  const usable = [EVERYONE, upperSecondary ? UPPER_SECONDARY : NOT_UPPER_SECONDARY];
  const reasons = types
    .map((o) => o.fields)
    .filter((t) => ordinal(t.kind) === KIND_REASON && !t.inactive && usable.includes(num(t.usableBy)))
    .map((t) => ({ id: num(t.id), name: str(t.name) }))
    .filter((r) => r.name !== FREE_TEXT)
    .sort((a, b) => a.name.localeCompare(b.name, "da"));

  const at = ([hours, minutes]: readonly [number, number]) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes).getTime();
  return {
    studentId,
    reasons,
    registered: valuesOf(schedule?.absences)
      .flatMap((list) => list.items)
      .filter((o): o is GwtObject => o instanceof GwtObject)
      .map((o) => toAbsence(o, types))
      .filter((a) => a.from < addDays(date, 1) && a.to > date),
    from: new Date(Math.min(at(DAY_STARTS), ...lessons.map((l) => l.start.getTime()))),
    to: new Date(Math.max(at(DAY_ENDS), ...lessons.map((l) => l.end.getTime()))),
  };
}

/** Studie+ asks for a text of your own when this one is chosen. */
const FREE_TEXT = "*Fritekst*";

// ───────────────────────── changing ─────────────────────────

async function send(cfg: Config, frava: GwtObject, done: number): Promise<GwtObject> {
  const list = new GwtObject(typeName("ArrayList"), {}, [frava]);
  const answer = await call(cfg, "fravaservice", "sletIndsetEgenFrava", ["java.util.List"], (w) => w.object(list));
  const result = obj(answer.object()?.items[0]);
  if (!result || ordinal(result.fields.status) !== done) throw new RefusedError("");
  return result;
}

/** Gives a reason for being absent the whole day. */
export async function registerAbsence(cfg: Config, day: AbsenceDay, reason: AbsenceReason): Promise<Absence> {
  const absence = { id: -1, reasonId: reason.id, name: reason.name, from: day.from, to: day.to };
  const result = await send(cfg, toFrava(day.studentId, absence, CREATE), CREATED);
  return { ...absence, id: num(result.fields.id) };
}

/** Takes a reason back. Nothing happens if it is already gone. */
export async function removeAbsence(cfg: Config, absence: Absence): Promise<void> {
  const day = await getAbsenceDay(cfg, absence.from);
  const found = day.registered.find((a) => a.id === absence.id);
  if (found) await send(cfg, toFrava(day.studentId, found, DELETE), DELETED);
}
