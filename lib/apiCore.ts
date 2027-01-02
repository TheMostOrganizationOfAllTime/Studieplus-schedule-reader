// Talks to Studie+: the request and "fetch a week".
// Platform-neutral (no Node imports), so the server AND the app can use it.
// The Node-only parts (config.json, saving raw responses) live in api.ts.

import { addDays, mondayOf, startOfDayOf } from "./times.ts";
import { decodeRoom, decodeTeacher, parseSchedule } from "./decoder.ts";
import { GwtObject, typeName } from "./gwt.ts";
import { connect, SKEMA } from "./program.ts";
import {
  FormatError,
  ScheduleError,
  Teacher,
  type Config,
  type Day,
  type RoomWeek,
} from "./types.ts";

export { HOST, setTokenRefresher, timeoutSignal } from "./http.ts";

/** The app and the server see the version when they log in. It is only used if the page doesn't tell. */
const { ask } = connect(SKEMA, (cfg) =>
  cfg.strongName
    ? {
        permutation: cfg.permutation,
        strongNames: { ...SKEMA.version.strongNames, skemaservice: cfg.strongName },
      }
    : null,
);

const UDATE_TYPE = typeName("UDate");
const LIST_TYPE =
  "dk.uddata.services.interfaces.SkemaService$ListeType/2116933036";
const STRING_TYPE = typeName("String");
/** The only ListeType value seen so far: it means "schedule of a room". */
const LIST_TYPE_ROOM = 0;
const LIST_TYPE_DEFAULT = 0;
const TEACHER_FLAG = 0;

const udate = (d: Date) =>
  new GwtObject(UDATE_TYPE, {
    marker: "UDate:", year: d.getFullYear() - 1900, month: d.getMonth(), day: d.getDate(), hour: 0, minute: 0, second: 0,
  });

/** Raw response with your own schedule, from and including both days. */
export const fetchDaysText = (cfg: Config, from: Date, to: Date): Promise<string> =>
  ask(cfg, "skemaservice", "hentEgnePersSkemaData", [UDATE_TYPE, UDATE_TYPE], (w) =>
    w.object(udate(from)).object(udate(to)),
  );

/** Raw response with your own schedule for Monday..Sunday of the given week. */
export function fetchWeekText(cfg: Config, monday: Date): Promise<string> {
  return fetchDaysText(cfg, monday, addDays(monday, 6));
}

/** Raw response with a room's schedule for Monday..Sunday of the given week. */
export function fetchRoomWeekText(
  cfg: Config,
  roomId: number,
  monday: Date,
): Promise<string> {
  return ask(
    cfg,
    "skemaservice",
    "hentLokaSkemaData",
    [LIST_TYPE, STRING_TYPE, UDATE_TYPE, UDATE_TYPE],
    (w) =>
      w
        .string(LIST_TYPE)
        .int(LIST_TYPE_ROOM)
        .string(String(roomId))
        .object(udate(monday))
        .object(udate(addDays(monday, 6))),
  );
}

export function fetchTeacherWeekText(
  cfg: Config,
  teacherId: number,
  monday: Date,
): Promise<string> {
  return ask(
    cfg,
    "skemaservice",
    "hentMedaSkemaData",
    [LIST_TYPE, STRING_TYPE, UDATE_TYPE, UDATE_TYPE, "I"],
    (w) =>
      w
        .string(LIST_TYPE)
        .int(LIST_TYPE_DEFAULT)
        .string(String(teacherId))
        .object(udate(monday))
        .object(udate(addDays(monday, 6)))
        .int(TEACHER_FLAG),
  );
}

/** Called with the raw response text before it is decoded (the server uses it to save debug files). */
export type RawHandler = (text: string) => void;

/** Fetches and decodes one week. Always returns 7 days (Mon..Sun); days without lessons have []. */
export async function getWeek(
  cfg: Config,
  monday: Date,
  onRaw?: RawHandler,
): Promise<Day[]> {
  const text = await fetchWeekText(cfg, monday);
  onRaw?.(text);
  // Nothing at all isn't a week without lessons.
  if (/^\/\/OK\[0,\[/.test(text)) throw new FormatError("Studie+ sent an empty answer instead of a schedule.");
  return parseSchedule(text, monday);
}

/** Fetches one week of a room's schedule, together with the room's name. */
export async function getRoomWeek(
  cfg: Config,
  roomId: number,
  monday: Date,
  onRaw?: RawHandler,
): Promise<RoomWeek> {
  const text = await fetchRoomWeekText(cfg, roomId, monday);
  onRaw?.(text);
  const room = decodeRoom(text) ?? {
    id: roomId,
    name: null,
    description: null,
  };
  return { room, days: parseSchedule(text, monday) };
}

/** One week of a teacher's schedule. Always 7 days (Mon..Sun). */
export async function getTeacherWeek(
  cfg: Config,
  teacherId: number,
  monday: Date,
  onRaw?: RawHandler,
): Promise<{ days: Day[]; teacher: Teacher }> {
  const text = await fetchTeacherWeekText(cfg, teacherId, monday);
  onRaw?.(text);
  const teacher = decodeTeacher(text, teacherId);
  if (teacher === null) throw new ScheduleError("Invalid teacher ID");
  return { days: parseSchedule(text, monday), teacher };
}

/** Looks up a teacher by id (one network call). Null if the id is not a teacher. */
export async function getTeacher(
  cfg: Config,
  teacherId: number,
  monday: Date = mondayOf(startOfDayOf(new Date())),
): Promise<Teacher | null> {
  return decodeTeacher(await fetchTeacherWeekText(cfg, teacherId, monday), teacherId);
}
