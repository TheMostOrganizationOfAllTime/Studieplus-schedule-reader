// Decodes a Studie+ "skemaservice" response (GWT-RPC) into Lesson objects.
//
// exactSchedule.ts reads the whole response, and is tried first. What is here finds lessons without knowing the
// format of everything around them, so it still works when something else in the response can't be read.
//
// The response looks like  //OK[ ...numbers..., ["string table"...], 0, 7 ]
// The numbers are a data stream stored in reverse. Every string is a 1-based index into the table,
// so a lesson is found by looking for known patterns of numbers and looking the strings up.
// Everything in a lesson below is described in "file order" (the writer's order is the reverse).

import { readExactly, readRecord } from "./exactSchedule.ts";
import { hasChangedTypes, reportFormat } from "./formatReport.ts";
import { addDays, dateKey } from "./times.ts";
import {
  FormatError,
  Lesson,
  ScheduleError,
  Teacher,
  type Day,
  type Room,
} from "./types.ts";

/** Booking-type lessons carry two strings: a TYPE (Elevmøde, Eksamen, Forberedelse...) and a TITLE
 *  (a free text, or the subject for exams). For these types the TITLE is shown as the subject and the
 *  TYPE as the remark. For every other type it is the other way around. */
const EXAM_TYPES = new Set(["Eksamen", "Forberedelse"]);

/** One date = minute,hour,day,month(0-based),year-1900,<2 refs>. A lesson holds two in a row (start,
 *  end); the back-references force the end to share day/month/year with the start. */
const LESSON_RE =
  /(?<![\d-])(\d+),(\d+),(\d+),(\d+),(1\d\d),(\d+),(\d+),0,(\d+),(\d+),\3,\4,\5,\6,\7(?!\d)/g;

/** GWT splits strings longer than 65535 characters into pieces joined with "+", so one table entry is
 *  "part1"+"part2"+... The table may also be empty. */
const STR = String.raw`"(?:[^"\\]|\\.)*"`;
const ITEM = `${STR}(?:\\+${STR})*`;
const TABLE_RE = new RegExp(
  String.raw`,\[((?:${ITEM}(?:,${ITEM})*)?)\],\d+,\d+\]\s*$`,
);
const ITEM_RE = new RegExp(ITEM, "gs");
const PART_RE = new RegExp(STR, "gs");

// ------------------------------------------------------------------ string table

function unescapeGwt(text: string): string {
  return text.replace(
    /\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/gs,
    (_, e: string) => {
      if (e.length > 1) return String.fromCharCode(parseInt(e.slice(1), 16));
      switch (e) {
        case "n":
          return "\n";
        case "t":
          return "\t";
        case "r":
          return "\r";
        case "b":
          return "\b";
        case "f":
          return "\f";
        case "0":
          return "\0";
        default:
          return e; // \\ \" \/
      }
    },
  );
}

function readStringTable(text: string): string[] {
  const match = TABLE_RE.exec(text);
  if (!match)
    throw new ScheduleError(
      "Could not find the string table at the end of the response.",
    );
  return [...match[1].matchAll(ITEM_RE)].map((item) =>
    [...item[0].matchAll(PART_RE)]
      .map((part) => unescapeGwt(part[0].slice(1, -1)))
      .join(""),
  );
}

/** Notes are sent as HTML (and a flattened plain version). Rebuild readable text with line breaks. */
export function htmlToText(source: string): string {
  const text = source
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>|<\/h\d>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&amp;/g, "&");
  const lines = text
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim());
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ------------------------------------------------------------------ regex helpers

/** 1-based index of the first table entry starting with `prefix` (how the data stream refers to it). */
function indexOfClass(table: string[], prefix: string): number | null {
  const i = table.findIndex((s) => s.startsWith(prefix));
  return i === -1 ? null : i + 1;
}

/** Builds a regex from a table index, or null if that class is not in this response. */
function build(
  index: number | null,
  make: (n: number) => string,
  flags = "g",
): RegExp | null {
  return index === null ? null : new RegExp(make(index), flags);
}

/** Runs a "g" regex from `from` onward, or a "y" regex exactly at `from`. */
function execFrom(re: RegExp, text: string, from = 0): RegExpExecArray | null {
  re.lastIndex = from;
  return re.exec(text);
}

function makeDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date | null {
  const date = new Date(year, month, day, hour, minute);
  const ok =
    date.getMonth() === month &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute;
  return ok ? date : null;
}

// ------------------------------------------------------------------ decoding

const byTime = (a: Lesson, b: Lesson) =>
  a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime();

/** Some lessons only have a booking type and a title. */
function nameLesson(lesson: Lesson, bookingType: string): void {
  if (lesson.subject) return;
  const title = lesson.remark;
  if (EXAM_TYPES.has(bookingType)) {
    lesson.subject = title || bookingType;
    lesson.remark = bookingType;
    if (!lesson.level) {
      const split = /^(.*?)\s+([A-Z])$/.exec(lesson.subject.trim()); // "Kemi B" -> "Kemi" + "B"
      if (split) [, lesson.subject, lesson.level] = split;
    }
  } else if (bookingType) {
    lesson.subject = bookingType;
    lesson.remark = title;
  }
}

/**
 * Turns a raw response into a flat list of lessons, sorted by time. Throws a FormatError if there may be lessons in it
 * that can't be read: a schedule that is wrongly empty would turn off the alarm.
 */
export function decodeLessons(text: string): { lessons: Lesson[]; guessed: boolean } {
  if (!text.startsWith("//OK")) {
    throw new ScheduleError(
      "Server did not return a schedule:\n  " + text.slice(0, 300),
    );
  }
  let problem: string;
  try {
    const { lessons: raw, guessed } = readExactly(text, (plain, html) => htmlToText(html) || plain.trim());
    const seen = new Set<string>();
    const lessons = raw
      .map(({ lesson, bookingType }) => {
        nameLesson(lesson, bookingType);
        return lesson;
      })
      .filter((l) => !seen.has(keyOf(l)) && seen.add(keyOf(l)))
      .sort(byTime);
    if (guessed) {
      reportFormat("guessed", text, "The times were found by their values");
      return { lessons, guessed };
    }
    return hasChangedTypes(text) ? accept(lessons, text) : compare(lessons, text);
  } catch (e) {
    problem = e instanceof FormatError ? e.message : `${(e as Error).name} while reading`;
  }

  let lessons: Lesson[] = [];
  try {
    lessons = searchLessons(text);
  } catch (e) {
    problem += `. ${e instanceof ScheduleError ? e.message : `${(e as Error).name} while searching`}`;
  }
  reportFormat(lessons.length > 0 ? "guessed" : "unreadable", text, problem);
  if (lessons.length === 0) throw new FormatError(problem);
  return { lessons, guessed: true };
}

const keyOf = (l: Lesson) => `${l.start.getTime()}|${l.end.getTime()}|${l.eventId}`;

function accept(lessons: Lesson[], text: string) {
  reportFormat("expected", text);
  return { lessons, guessed: false };
}

const DETAILS = ["subject", "level", "rooms", "teachers", "classes", "homework", "note"] as const;

/**
 * As long as the format is the one the patterns were made for, they have to find the same lessons. They have been used
 * for longer, so they decide if not. That is only about details, or about a lesson that would otherwise be missing.
 */
function compare(lessons: Lesson[], text: string): { lessons: Lesson[]; guessed: boolean } {
  let searched: Lesson[];
  try {
    searched = searchLessons(text);
  } catch {
    return accept(lessons, text);
  }
  const exact = new Map(lessons.map((l) => [keyOf(l), l]));
  const missing = searched.filter((l) => !exact.has(keyOf(l))).length;
  if (missing > 0) {
    reportFormat("guessed", text, `The two ways to read it don't agree: ${missing} of ${searched.length} lessons`);
    return { lessons: searched, guessed: true };
  }
  const different = DETAILS.filter((name) =>
    searched.some((l) => JSON.stringify(l[name]) !== JSON.stringify(exact.get(keyOf(l))![name])),
  );
  if (different.length === 0) return accept(lessons, text);
  reportFormat("differs", text, `The two ways to read it don't agree about: ${different.join(", ")}`);
  const known = new Map(searched.map((l) => [keyOf(l), l]));
  return { lessons: lessons.map((l) => known.get(keyOf(l)) ?? l), guessed: false };
}

/** Finds the lessons by what they look like. */
function searchLessons(text: string): Lesson[] {
  const table = readStringTable(text);
  const str = (ref: string | number): string => table[Number(ref) - 1] ?? ""; // "" for null/empty

  const med = indexOfClass(
    table,
    "dk.uddata.model.skema.SkemaBegivenhed$MedarbejderISkema",
  );
  const lok = indexOfClass(
    table,
    "dk.uddata.model.skema.SkemaBegivenhed$LokalerISkema",
  );
  const akt = indexOfClass(
    table,
    "dk.uddata.model.skema.SkemaBegivenhed$AktiviteterISkema",
  );
  const arr = indexOfClass(table, "java.util.ArrayList");
  const int = indexOfClass(table, "java.lang.Integer");
  const noteClass = indexOfClass(
    table,
    "dk.uddata.model.skemanoter.SkemaNote2",
  );

  // --- notes and homework, keyed by event id. One record, in file order:
  //     notePlain, noteHtml, hwPlain, hwHtml, flag, id, class, teacher, <optional Integer>, <SkemaNote2>,
  //     eventId, <Integer>
  // The optional Integer is 0 if empty, "value,<Integer>" if not, or negative if it was sent before.
  const notes = new Map<number, { note: string; homework: string }>();
  if (noteClass !== null && int !== null) {
    const noteRe = new RegExp(
      String.raw`(?<![\d-])(\d+),(\d+),(\d+),(\d+),[01],-?\d+,\d+,-?\d+,(?:(?:-?\d+,${int}|0|-\d+),)?${noteClass},(\d+),${int}(?!\d)`,
      "g",
    );
    const best = (plain: string, html: string) =>
      htmlToText(str(html)) || str(plain).trim();
    for (const m of text.matchAll(noteRe)) {
      notes.set(Number(m[5]), {
        note: best(m[1], m[2]),
        homework: best(m[3], m[4]),
      });
    }
  }

  // --- patterns inside one lesson's data
  const teacherRe = build(
    med,
    (n) => String.raw`(?<![\d-])\d+,(\d+),\d+,${n}(?!\d)`,
  );
  const roomRe = build(
    lok,
    (n) => String.raw`(?<![\d-])\d+,(\d+),\d+,${n}(?!\d)`,
  );
  // lesson number + subject:  <count>,<ArrayList>,<lessonNo>,0,<subject>,0,0,0
  const coreRe = build(arr, (n) => String.raw`,\d+,${n},(\d),0,(\d+),0,0,0,`);
  // level (A/B/C):  ...,0,0,<id>,<Integer>,<level>,0,
  const levelRe = build(int, (n) => String.raw`,0,0,\d+,${n},(\d+),0,`);
  // remark = the string right before the first "group" entry; the token before the remark is the booking
  // type (0 for normal lessons). A group entry is:
  //   <0 or -1>,<name>,<HOLD|STAM|OVAK>,<id>,<x>,<AktiviteterISkema>
  const remarkRe = build(
    akt,
    (n) => String.raw`,(\d+),-?\d+,\d+,\d+,\d+,\d+,${n},`,
  );
  const chainRe = build(
    akt,
    (n) => String.raw`(?:,-?\d+,\d+,\d+,\d+,\d+,${n})+`,
    "y",
  );
  const entryRe = build(akt, (n) => String.raw`,-?\d+,(\d+),\d+,\d+,\d+,${n}`);
  const idRe = build(int, (n) => String.raw`,\d+,${n},(\d+),${n},`);
  // A reason for absence also has a start and an end, but isn't a lesson. What follows its dates:
  //   <2 strings>,<changed at>,<student id>,<id>,<reason>,<Frava>
  // Everything but the strings and the id is a negative number if it was sent before.
  const absenceRe = build(
    indexOfClass(table, "dk.uddata.model.skema.Frava/"),
    (n) =>
      String.raw`,\d+,\d+,(?:(?:\d+,){7}\d+|-\d+|0)(?:,(?:\d+,${int}|-\d+|0)),-?\d+,(?:\d+,${int}|-\d+|0),${n}(?!\d)`,
    "y",
  );
  const id7Re = build(int, (n) => String.raw`(?<![\d-])(\d{7,}),${n}(?!\d)`);

  const matches = [...text.matchAll(LESSON_RE)];
  const lessons: Lesson[] = [];
  const seen = new Set<string>();

  matches.forEach((m, n) => {
    const [minute, hour, day, month, year, minute2, hour2] = [
      m[1],
      m[2],
      m[3],
      m[4],
      m[5],
      m[8],
      m[9],
    ].map(Number);
    const start = makeDate(1900 + year, month, day, hour, minute);
    const end = makeDate(1900 + year, month, day, hour2, minute2);
    if (!start || !end || start >= end) return;

    // The data of this lesson runs until the next lesson's dates begin.
    const segStart = (m.index ?? 0) + m[0].length;
    const segEnd =
      n + 1 < matches.length
        ? (matches[n + 1].index ?? text.length)
        : text.length;
    const seg = text.slice(segStart, segEnd);
    if (absenceRe && execFrom(absenceRe, text, segStart)) return;

    const idMatch =
      (idRe && execFrom(idRe, seg)) || (id7Re && execFrom(id7Re, seg)) || null;
    const eventId = idMatch ? Number(idMatch[1]) : null;
    const key = `${start.getTime()}|${end.getTime()}|${eventId}`;
    if (seen.has(key)) return;
    seen.add(key);

    const lesson = new Lesson(start, end);
    lesson.eventId = eventId;

    const levelMatch = levelRe && execFrom(levelRe, seg);
    if (levelMatch && /^[A-Z]$/.test(str(levelMatch[1])))
      lesson.level = str(levelMatch[1]);

    const core = coreRe && execFrom(coreRe, seg);
    let after = 0; // where to continue searching in `seg`
    if (core) {
      after = core.index + core[0].length;
      lesson.index = Number(core[1]);
      lesson.subject = str(core[2]).trim();
      // The writer's order is the reverse of the file order, so reverse to get display order.
      const region = seg.slice(0, after);
      if (teacherRe)
        lesson.teachers = [...region.matchAll(teacherRe)]
          .map((t) => str(t[1]))
          .reverse();
      if (roomRe)
        lesson.rooms = [...region.matchAll(roomRe)]
          .map((r) => str(r[1]))
          .reverse();
    }

    const remarkMatch = remarkRe && execFrom(remarkRe, seg, after);
    if (remarkMatch) {
      const remarkStart = remarkMatch.index + 1; // skip the leading comma
      const remarkEnd = remarkStart + remarkMatch[1].length;
      lesson.remark = str(remarkMatch[1]).trim();

      // Student groups ("Class"): the chain of group entries that follows the remark.
      const chain = chainRe && execFrom(chainRe, seg, remarkEnd);
      if (chain && entryRe) {
        const names = [...chain[0].matchAll(entryRe)]
          .map((e) => str(e[1]))
          .reverse();
        lesson.classes = names.filter((name) => name && !name.startsWith("*")); // skip *BOOKING
      }

      const before = seg.slice(0, remarkStart - 1);
      const prev = before.slice(before.lastIndexOf(",") + 1);
      nameLesson(lesson, /^\d+$/.test(prev) ? str(prev).trim() : "");
    }

    const extra = eventId === null ? undefined : notes.get(eventId);
    if (extra) {
      lesson.homework = extra.homework;
      lesson.note = extra.note;
    }
    lessons.push(lesson);
  });

  return lessons.sort(byTime);
}

/** Reads the room info from a room schedule response (hentLokaSkemaData). Null if there is none.
 *  The room record, in file order:
 *    <label>,<capacity?>,0,"",<name>,<description>,"",<id>,0,<name>,0,<Lokale>,<id>,<Integer> */
export function decodeRoom(text: string): Room | null {
  if (!text.startsWith("//OK")) return null;
  const table = readStringTable(text);
  const lokale = indexOfClass(table, "dk.uddata.model.skema.Lokale/");
  const int = indexOfClass(table, "java.lang.Integer");
  if (lokale === null || int === null) return null;
  const re = new RegExp(
    String.raw`(?<![\d-])\d+,\d+,\d+,\d+,(\d+),(\d+),\d+,(\d+),0,(\d+),0,${lokale},\d+,${int}(?!\d)`,
  );
  const m = re.exec(text);
  if (!m) {
    const room = readRecord(text, "Lokale");
    return room && { id: Number(room.id), name: String(room.name ?? "") || null, description: String(room.description ?? "") || null };
  }
  const str = (ref: string) => table[Number(ref) - 1]?.trim() || null;
  // The name appears twice in the record; some rooms (e.g. "Virtuel T1") only have it in the first slot.
  return {
    id: Number(m[3]),
    name: str(m[1]) ?? str(m[4]),
    description: str(m[2]),
  };
}

/** Groups a response into days.
 *  With `monday`: exactly Mon..Sun of that week (empty days included, other weeks ignored).
 *  Without: only the days that have lessons. */
export function parseSchedule(text: string, monday?: Date): Day[] {
  const byDay = new Map<string, Lesson[]>();
  const { lessons, guessed } = decodeLessons(text);
  const extra = guessed ? { guessed } : {};
  for (const lesson of lessons) {
    const key = dateKey(lesson.start);
    byDay.set(key, [...(byDay.get(key) ?? []), lesson]);
  }
  if (monday) {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      return { date, lessons: byDay.get(dateKey(date)) ?? [], ...extra };
    });
  }
  return [...byDay.keys()].sort().map((key) => {
    const lessons = byDay.get(key)!;
    return {
      date: new Date(
        lessons[0].start.getFullYear(),
        lessons[0].start.getMonth(),
        lessons[0].start.getDate(),
      ),
      lessons,
      ...extra,
    };
  });
}

/** Reads the teacher info from a teacher schedule response (hentMedaSkemaData) for `id`. Null if there is none. */
export function decodeTeacher(text: string, id?: number): Teacher | null {
  if (!text.startsWith("//OK")) return null;
  const table = readStringTable(text);
  const med = indexOfClass(table, "dk.uddata.model.bruger.Medarbejder/");
  const int = indexOfClass(table, "java.lang.Integer");
  if (med === null || int === null) return null;
  const re = new RegExp(
    String.raw`(?<![\d-])\d+,(\d+),(?:-?\d+,){1,2}?${int},0,(\d+),0,0,(\d+),0,(?:-?\d+,){0,20}?${med},(\d+),${int}(?!\d)`,
  );
  const m = re.exec(text);
  if (!m) {
    const teacher = readRecord(text, "Medarbejder", id);
    return teacher && new Teacher(
      Number(teacher.id), String(teacher.initials ?? ""), [teacher.firstName, teacher.lastName].filter(Boolean).join(" "),
    );
  }
  const str = (ref: string) => table[Number(ref) - 1]?.trim() ?? "";
  const name = [str(m[2]), str(m[3])].filter(Boolean).join(" ");
  return new Teacher(Number(m[4]), str(m[1]), name);
}
