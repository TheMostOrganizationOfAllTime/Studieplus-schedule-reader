import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSchedule } from "../lib/decoder.ts";

const table = [
  "dk.uddata.gwt.comm.shared.UDate/2314285719", // 1
  "UDate:",
  "java.lang.Integer/3438268394", // 3
  "java.util.ArrayList/4159755760", // 4
  "dk.uddata.model.skemanoter.SkemaNote2/3654740673", // 5
  "Biologi", // 6
  "", // 7
  "Read chapter 1. Then 2.", // 8
  "<div>Read chapter 1.<br>Then 2.</div>",
  "Bring a pen", // 10
  "Bring a <b>pen</b>",
  "dk.uddata.model.skema.Frava/3783712898", // 12
  "-",
];

/** One lesson on Mon 7 Dec 2026, cut down to the parts that are read here. The numbers are in file order. */
const lesson = (hour: number, id: number) =>
  `15,${hour},7,11,126,1,2,0,15,${hour + 1},7,11,126,1,2,9,99,3,${id},3,0,1,4,1,0,6,0,0,0,0`;

/** A note as Studie+ sends it. `owner` is the field right before the class, which can take several forms. */
const note = (id: number, [note, noteHtml, homework, homeworkHtml]: number[], owner: string) =>
  `${note},${noteHtml},${homework},${homeworkHtml},0,1234,7,567,${owner}5,${id},3`;

const response = (parts: string[]) =>
  `//OK[${parts.join(",")},[${table.map((s) => JSON.stringify(s)).join(",")}],0,7]`;

test("lessons get their homework and notes", () => {
  for (const owner of ["0,", "", "-42,", "88,3,"]) {
    const [day] = parseSchedule(
      response([
        note(5000001, [10, 11, 8, 9], owner),
        note(5000002, [10, 11, 7, 7], owner),
        lesson(8, 5000001),
        lesson(10, 5000002),
        lesson(12, 5000003),
      ]),
    );
    assert.deepEqual(
      day.lessons.map((l) => [l.eventId, l.subject, l.homework, l.note]),
      [
        [5000001, "Biologi", "Read chapter 1.\nThen 2.", "Bring a pen"],
        [5000002, "Biologi", "", "Bring a pen"],
        [5000003, "Biologi", "", ""],
      ],
      `with "${owner}" before the class`,
    );
  }
});

test("a reason for absence isn't a lesson", () => {
  // Mon 7 Dec 2026, 7:30 to 16:00
  const dates = "30,7,7,11,126,1,2,0,0,16,7,11,126,1,2";
  const changed = "15,59,17,6,11,126,2,1";
  for (const rest of [`${changed},4242,3,77,31,3`, `${changed},-12,77,-9`, "-14,-12,77,-9"]) {
    const [day] = parseSchedule(response([lesson(8, 5000001), `${dates},13,13,${rest},12,1`, lesson(10, 5000002)]));
    assert.deepEqual(day.lessons.map((l) => l.eventId), [5000001, 5000002], rest);
  }
});
