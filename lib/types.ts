import { startOfDayOf } from "./times.ts";

/** One entry in the schedule. */
export class Lesson {
  readonly start: Date;
  readonly end: Date;
  /** Lesson number 1-6. 0 for non-lesson slots (booking, class day). null if unknown. */
  index: number | null = null;
  /** "Biologi" */
  subject = "";
  /** "A", "B", "C" or "" */
  level = "";
  /** ["D2366", "Virtuel C"] */
  rooms: string[] = [];
  /** ["msh", "lear", "rbe"] */
  teachers: string[] = [];
  /** Student groups, e.g. ["24vfcbiB"]. Empty for booking lessons. */
  classes: string[] = [];
  note = "";
  homework = "";
  remark = "";
  /** Studie+'s internal id, useful for debugging. */
  eventId: number | null = null;

  constructor(start: Date, end: Date) {
    this.start = start;
    this.end = end;
  }

  /** Subject with level, e.g. "Biologi B". */
  get title(): string {
    return `${this.subject} ${this.level}`.trim();
  }

  // in class Lesson
  static fromJSON(d: Record<string, any>): Lesson {
    const lesson = new Lesson(new Date(d.start), new Date(d.end));
    lesson.index = d.index ?? null;
    lesson.subject = d.subject ?? "";
    lesson.level = d.level ?? "";
    lesson.rooms = d.rooms ?? [];
    lesson.teachers = d.teachers ?? [];
    lesson.classes = d.classes ?? [];
    lesson.note = d.note ?? "";
    lesson.homework = d.homework ?? "";
    lesson.remark = d.remark ?? "";
    lesson.eventId = d.eventId ?? null;
    return lesson;
  }
}

/** One calendar day and its lessons (sorted by start time). */
export interface Day {
  date: Date; // local midnight
  lessons: Lesson[];
  /** The format had changed and the lessons were found by searching, so some can be missing. */
  guessed?: boolean;
}

// next to the Day interface
export function dayFromJSON(d: { date: string; lessons: unknown[] }): Day {
  // `date` is midnight where the JSON was written. If this device is in another time zone, that can
  // be the day before, so go by the middle of the day.
  const midnight = new Date(d.date).getTime();
  const date = startOfDayOf(new Date(midnight + 12 * 3_600_000));
  // A lesson at 08:15 is at 08:15 on the school's clock, also if this was written in another time zone.
  const here = (time: string) => {
    const at = new Date(time);
    if (date.getTime() === midnight) return at;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, at.getTime() - midnight);
  };
  return {
    date,
    lessons: (d.lessons as Record<string, any>[]).map((l) =>
      Lesson.fromJSON({ ...l, start: here(l.start), end: here(l.end) }),
    ),
  };
}

/** A classroom, as reported by Studie+. */
export interface Room {
  id: number;
  /** "D4240". null if Studie+ sent no room info (invalid room id). */
  name: string | null;
  /** "Salon", "Teorilokale", ... null if none. */
  description: string | null;
}

/** One week of one room's schedule. */
export interface RoomWeek {
  room: Room;
  days: Day[];
}

/** A teacher (called "medarbejder"). */
export class Teacher {
  readonly id: number;
  readonly initials: string;
  readonly name: string;

  constructor(id: number, initials: string, name: string) {
    this.id = id;
    this.initials = initials;
    this.name = name;
  }
}

/** Settings read from config.json. */
export interface Config {
  instnr: string;
  utoken: string;
  /** Optional X-GWT-Permutation header value. */
  permutation: string;
  /** Optional override of the GWT strong name. */
  strongName: string;
  // the default range to scan for valid rooms.
  minRoomId: number;
  maxRoomId: number;
  minTeacherId: number;
  maxTeacherId: number;
}

/** An error whose message is meant to be shown to the user as-is. */
export class ScheduleError extends Error {}

/** Studie+ answered, but not in a way that can be read. Its message never holds anything from the answer but types. */
export class FormatError extends ScheduleError {}
