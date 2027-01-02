// Reads the lessons out of an answer from Studie+ by reading all of it, value by value.
//
// Nothing can be overlooked this way: if a single value is taken for something else, the rest doesn't add up, and
// it fails instead of giving a schedule with lessons missing. decoder.ts then searches for patterns instead.

import { formatOf } from "./formats.ts";
import { GwtObject, GwtReader, type GwtValue } from "./gwt.ts";
import { startOfDayOf } from "./times.ts";
import { FormatError, Lesson } from "./types.ts";

const obj = (v: GwtValue | undefined): GwtObject | null => (v instanceof GwtObject ? v : null);
const str = (v: GwtValue | undefined): string => (typeof v === "string" ? v : "");
const num = (v: GwtValue | undefined): number | null => {
  const value = obj(v) ? obj(v)!.fields.value : v;
  return typeof value === "number" ? value : null;
};

/** Studie+ sends the time on the clock at the school. Seconds never matter. */
function toDate(v: GwtValue | undefined): Date | null {
  const f = obj(v)?.fields;
  const parts = f && [f.year, f.month, f.day, f.hour, f.minute].map(num);
  if (!parts || parts.some((p) => p === null)) return null;
  const [year, month, day, hour, minute] = parts as number[];
  const date = new Date(1900 + year, month, day, hour, minute);
  const exists = date.getMonth() === month && date.getDate() === day && date.getHours() === hour;
  return exists ? date : null;
}

const sameDay = (a: Date, b: Date) => startOfDayOf(a).getTime() === startOfDayOf(b).getTime();

/** One lesson with what else is needed to name it, see nameLesson in decoder.ts. */
export interface RawLesson {
  lesson: Lesson;
  bookingType: string;
}

export interface ExactResult {
  lessons: RawLesson[];
  /** The times had to be found by looking at the values, because the fields can't be told apart by their format. */
  guessed: boolean;
}

/** `noteText` makes one text of the plain and the HTML version of a note. */
export function readExactly(text: string, noteText: (plain: string, html: string) => string): ExactResult {
  const reader = new GwtReader(text.slice(4));
  reader.object();
  reader.end();

  const found = reader.seen.filter((o) => o.name === "SkemaBegivenhed");
  if (found.length === 0) {
    // Perhaps the lessons are called something else now.
    const other = reader.seen.find((o) => !formatOf(o.type)?.fields?.some((f) => f.name) && datesOf(o).length > 1 && o.name.includes("Begivenhed"));
    if (other) throw new FormatError(`There are no lessons, but there is: ${other.type}`);
    return { lessons: [], guessed: false };
  }

  // Homework and notes come apart from the lessons, by the lesson's id.
  const notes = new Map<number, GwtObject>();
  for (const { items } of reader.seen)
    for (let i = 0; i + 1 < items.length; i += 2) {
      const id = num(items[i] ?? undefined);
      const note = obj(items[i + 1]);
      if (id !== null && note?.name === "SkemaNote2") notes.set(id, note);
    }

  const [start, end] = timeFields(found);
  const lessons = found.flatMap((o): RawLesson[] => {
    const from = toDate(o.fields[start]);
    let to = toDate(o.fields[end]);
    if (!from || !to || from >= to) return [];
    // What takes several days belongs to the first of them.
    if (!sameDay(from, to)) to = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 23, 59);

    const lesson = new Lesson(from, to);
    lesson.eventId = num(o.fields.eventId);
    lesson.index = num(o.fields.index);
    lesson.subject = str(o.fields.subject).trim();
    lesson.remark = str(o.fields.remark).trim();
    if (/^[A-Z]$/.test(str(o.fields.level))) lesson.level = str(o.fields.level);
    lesson.teachers = namesIn(o, ["teachers", "rooms"], "MedarbejderISkema");
    lesson.rooms = namesIn(o, ["rooms", "teachers"], "LokalerISkema");
    lesson.classes = namesIn(o, ["groups"], "AktiviteterISkema").filter((name) => name && !name.startsWith("*")); // skip *BOOKING

    const note = lesson.eventId === null ? undefined : notes.get(lesson.eventId)?.fields;
    if (note) {
      lesson.homework = noteText(str(note.homework), str(note.homeworkHtml));
      lesson.note = noteText(str(note.note), str(note.noteHtml));
    }
    return [{ lesson, bookingType: str(o.fields.bookingType).trim() }];
  });
  if (lessons.length === 0) throw new FormatError(`None of the ${found.length} lessons has a time`);
  return { lessons, guessed: start !== "start" || end !== "end" };
}

const datesOf = (o: GwtObject): string[] => Object.keys(o.fields).filter((name) => toDate(o.fields[name]));

/** The names in the lesson's lists with this type of item. Looks in all lists if the usual ones are gone. */
function namesIn(o: GwtObject, usual: string[], type: string): string[] {
  const lists = usual.some((name) => name in o.fields) ? usual.map((name) => o.fields[name]) : Object.values(o.fields);
  const names = lists
    .flatMap((v) => obj(v)?.items ?? [])
    .map(obj)
    .filter((item) => item?.name.endsWith(type))
    .map((item) => str(item!.fields.name));
  return [...new Set(names)];
}

/** With fewer lessons, two other dates could fit by chance. */
const ENOUGH_LESSONS = 3;

/**
 * Which fields hold the start and the end. If the format doesn't tell, it is the only two dates that make sense for
 * every lesson: on the same day, the end after the start, and at a time when people are awake.
 */
function timeFields(lessons: GwtObject[]): [start: string, end: string] {
  if (lessons.every((o) => "start" in o.fields && "end" in o.fields)) return ["start", "end"];
  const names = datesOf(lessons[0]);
  const fits = names.flatMap((start) =>
    names.filter((end) =>
      lessons.every((o) => {
        const [from, to] = [toDate(o.fields[start]), toDate(o.fields[end])];
        return from && to && from < to && sameDay(from, to) && from.getHours() >= 6;
      }),
    ).map((end): [string, string] => [start, end]),
  );
  if (lessons.length < ENOUGH_LESSONS || fits.length !== 1)
    throw new FormatError(`Can't tell which dates of ${lessons[0].type} are the start and the end`);
  return fits[0];
}

/**
 * What a room or teacher is listed under its id with. Null if there is none, or it can't be read for sure.
 * `asked` is the id that was asked for. It counts also if the record has another id of its own, as Studie+ numbers
 * the same person differently in different places.
 */
export function readRecord(text: string, type: string, asked?: number): Record<string, string | number> | null {
  const reader = new GwtReader(text.slice(4));
  try {
    reader.object();
    reader.end();
  } catch {
    return null;
  }
  for (const { items } of [...reader.seen].reverse())
    for (let i = 0; i + 1 < items.length; i += 2) {
      const record = obj(items[i + 1]);
      if (record?.name !== type) continue;
      const id = num(items[i]);
      if (id === null || id !== (asked ?? num(record.fields.id))) continue;
      return Object.fromEntries(
        Object.entries(record.fields).flatMap(([name, v]) => (typeof v === "string" ? [[name, v.trim()]] : [])).concat([["id", id as never]]),
      );
    }
  return null;
}
