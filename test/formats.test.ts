import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { getWeek } from "../lib/apiCore.ts";
import { getAssignments } from "../lib/assignments.ts";
import { decodeTeacher } from "../lib/decoder.ts";
import { adapt, forgetLearned, formatToText, learn, shortName, textToFormat } from "../lib/formats.ts";
import { onFormatReport, type FormatReport } from "../lib/formatReport.ts";
import { GwtObject, GwtReader, GwtWriter, typeName, type GwtValue } from "../lib/gwt.ts";
import { KNOWN_FORMATS } from "../lib/knownFormats.ts";
import { PageProgram } from "../lib/pageProgram.ts";
import { setProgramStore } from "../lib/program.ts";
import { FormatError, type Config } from "../lib/types.ts";
import { CHANGED, pageFormats, pageProgram } from "./program.ts";

const cfg = { instnr: "1", utoken: "token", permutation: "", strongName: "" } as Config;
const MONDAY = new Date(2026, 11, 7);

const reports: FormatReport[] = [];
let saved: string | null = null;
const realFetch = globalThis.fetch;
beforeEach(() => {
  reports.length = 0;
  saved = null;
  forgetLearned();
  setProgramStore({ load: async () => saved, save: (text) => void (saved = text) });
  onFormatReport((r) => reports.push(r));
});
afterEach(() => void (globalThis.fetch = realFetch));

const known = (short: string) => Object.entries(KNOWN_FORMATS).find(([type]) => shortName(type) === short)![1];

// ───────────────────────── a schedule, in any format ─────────────────────────

const o = (type: string, fields: Record<string, GwtValue> = {}) => new GwtObject(type, fields);
const own = (short: string, fields: Record<string, GwtValue> = {}) => o(typeName(short), fields);
const list = (...items: GwtValue[]) => new GwtObject(typeName("ArrayList"), {}, items);
const map = (...items: GwtValue[]) => new GwtObject(typeName("HashMap"), {}, items);
const integer = (value: number) => own("Integer", { value });
const time = (day: number, hour: number, minute = 0) =>
  own("UDate", { marker: "UDate:", year: 126, month: 11, day, hour, minute, second: 0 });

/** What Studie+ sends if its page has the formats in `changes`. `more` is for the fields that are new. */
function answer(changes: Record<string, string> = {}, more: Record<string, GwtValue> = {}): string {
  const type = (short: string) => {
    const [full] = Object.entries(KNOWN_FORMATS).find(([t]) => shortName(t) === short)!;
    if (!(short in changes)) return full;
    const changed = full.replace(/\d+$/, CHANGED);
    learn(changed, textToFormat(changes[short]));
    return changed;
  };
  const lesson = (id: number, day: number, hour: number, subject: string, room: string) => {
    const fields: Record<string, GwtValue> = {
      eventId: integer(id), start: time(day, hour, 15), end: time(day, hour + 1, 45), subject, level: "B", index: 1,
      remark: "Bring a pen", bookingType: "", levelId: integer(9), otherId: integer(99),
      groups: list(o(type("SkemaBegivenhed$AktiviteterISkema"), { name: "24a" }), o(type("SkemaBegivenhed$AktiviteterISkema"), { name: "*X" })),
      rooms: list(o(type("SkemaBegivenhed$LokalerISkema"), { name: room })),
      teachers: list(o(type("SkemaBegivenhed$MedarbejderISkema"), { name: "abc" }), o(type("SkemaBegivenhed$MedarbejderISkema"), { name: "def" })),
      ...more,
    };
    return o(type("SkemaBegivenhed"), byPosition(type("SkemaBegivenhed"), changes["SkemaBegivenhed"], fields));
  };
  const text = new GwtWriter().object(
    o(type("PersSkemaData"), {
      "#19": list(lesson(5000001, 7, 8, "Biologi", "D1"), lesson(5000002, 7, 10, "Dansk", "D2"), lesson(5000003, 9, 12, "Kemi", "D3")),
      "#21": map(integer(5000002), o(type("SkemaNote2"), { homework: "Read", homeworkHtml: "<p>Read</p>", note: "", noteHtml: "" })),
    }),
  ).toResponse();
  forgetLearned();
  return text;
}

/** Some names are lost when a format is learned, but Studie+ itself still knows which field is which. */
function byPosition(type: string, format: string | undefined, fields: Record<string, GwtValue>): Record<string, GwtValue> {
  if (!format) return { ...fields, "#27": fields.levelId, "#35": fields.otherId };
  const real = textToFormat(format).fields!;
  const learned = adapt(textToFormat(known(shortName(type))), textToFormat(format)).fields!;
  return Object.fromEntries(real.map(({ name }, i) => [learned[i].name ?? `#${i}`, (name && fields[name]) ?? null]));
}

/** Answers with `text`, and with a page that has `changes` if it is asked for. Gives the addresses that were used. */
function studie(text: string, page: string | null): string[] {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push(url.split("/").pop()!);
    if (init.method === "POST") return new Response(text);
    if (page === null) return new Response("", { status: 404 });
    return new Response(url.endsWith(".nocache.js") ? `x='${"AB".repeat(16)}'` : page);
  }) as typeof fetch;
  return calls;
}

const week = async () =>
  (await getWeek(cfg, MONDAY)).flatMap((d) =>
    d.lessons.map((l) => [l.start.getDay(), l.start.getHours(), l.end.getHours(), l.title, l.rooms.join(), l.teachers.join(), l.classes.join(), l.eventId, l.homework].join(" ")),
  );
const WEEK = ["1 8 9 Biologi B D1 abc,def 24a 5000001 ", "1 10 11 Dansk B D2 abc,def 24a 5000002 Read", "3 12 13 Kemi B D3 abc,def 24a 5000003 "];

const LESSON = known("SkemaBegivenhed");

// ───────────────────────── tests ─────────────────────────

test("the page's program tells the format of every type", () => {
  const program = new PageProgram(pageProgram(pageFormats({})));
  for (const [type, text] of Object.entries(KNOWN_FORMATS))
    assert.equal(formatToText(program.format(type)!), text.replace(/\w+:/g, ""), type);
  assert.equal(program.format("dk.uddata.Nothing/1"), null);
});

test("an unchanged schedule is read without looking at the page", async () => {
  const calls = studie(answer(), null);
  assert.deepEqual(await week(), WEEK);
  assert.deepEqual(calls, ["skemaservice"]);
  assert.deepEqual(reports[0], { state: "expected", types: [], problem: "" });
});

test("changes to a lesson are followed, and only looked up once", async () => {
  const changes: Record<string, Record<string, string>> = {
    "new text in front": { SkemaBegivenhed: `s ${LESSON}` },
    "new list in the middle": { SkemaBegivenhed: LESSON.replace("level:s", "o level:s") },
    "new number at the end": { SkemaBegivenhed: `${LESSON} i` },
    "unused fields gone": { SkemaBegivenhed: LESSON.replace("o.Integer s o.UDate o.SkemaNote2 ", "") },
    "several at once": { SkemaBegivenhed: `d b ${LESSON.replace("subject:s b", "subject:s l b")} s s` },
    "other types": { SkemaNote2: `b ${known("SkemaNote2")}`, "SkemaBegivenhed$LokalerISkema": "i i name:s i", PersSkemaData: `${known("PersSkemaData")} s` },
  };
  for (const [what, change] of Object.entries(changes)) {
    forgetLearned();
    saved = null;
    setProgramStore({ load: async () => saved, save: (text) => void (saved = text) });
    reports.length = 0;
    const calls = studie(answer(change), pageProgram(pageFormats(change)));
    assert.deepEqual(await week(), WEEK, what);
    assert.equal(reports[0].state, "adapted", what);
    assert.deepEqual(reports[0].types.map(shortName).sort(), Object.keys(change).sort(), what);
    assert.deepEqual(await week(), WEEK, what);
    assert.deepEqual(calls, ["skemaservice", "skema.nocache.js", `${"AB".repeat(16)}.cache.js`, "skemaservice"], what);

    // After a restart it is still known.
    forgetLearned();
    setProgramStore({ load: async () => saved, save: () => assert.fail("nothing new") });
    assert.deepEqual(await week(), WEEK, what);
    assert.equal(calls.length, 5, what);
  }
});

test("a type that is sent for the first time isn't a change", async () => {
  const rare = "dk.uddata.model.skema.SkemaTools$Rare/1";
  const format = textToFormat("=ONE,TWO");
  learn(rare, format);
  const calls = studie(answer({}, { "#15": o(rare, { ordinal: 1 }) }), pageProgram({ ...pageFormats({}), [rare]: format }));
  assert.deepEqual(await week(), WEEK);
  assert.equal(calls.length, 3, "its format is still looked up");
  assert.deepEqual(reports[0], { state: "expected", types: [], problem: "" });
});

test("a new date next to the start and end is told apart by its value", async () => {
  // Both are in the wrong place for a lesson: one is always midnight, the other the day before.
  for (const [extra, hour] of [["changed", 0], ["booked", 3]] as const) {
    const change = { SkemaBegivenhed: LESSON.replace("end:o.UDate", `${extra}:o.UDate end:o.UDate`) };
    studie(answer(change, { [extra]: time(1, hour) }), pageProgram(pageFormats(change)));
    assert.deepEqual(await week(), WEEK);
    assert.equal(reports.at(-1)!.state, "guessed");
    assert.ok((await getWeek(cfg, MONDAY)).every((d) => d.guessed));
    forgetLearned();
  }
});

test("if the two ways of reading don't agree, the older one decides", async () => {
  // The older one needs the number that Studie+ sends after the level.
  studie(answer({}, { levelId: null }), null);
  assert.ok((await week()).every((l) => !l.includes(" B ")));
  assert.deepEqual(reports[0], { state: "differs", types: [], problem: "The two ways to read it don't agree about: level" });
});

test("a schedule that can't be read is never an empty one", async () => {
  // The times are gone, so nothing can be done.
  const change = { SkemaBegivenhed: LESSON.replace("end:o.UDate start:o.UDate", "end:l start:l") };
  studie(answer(change, { start: 1, end: 2 }), pageProgram(pageFormats(change)));
  await assert.rejects(week(), FormatError);
  assert.equal(reports[0].state, "unreadable");
  assert.ok(!/Biologi|abc|D1/.test(JSON.stringify(reports)), "a report has nothing about the user");

  for (const nothing of ["//OK[0,[],0,7]", "//OK[1,2,3]", "//OK{}"]) {
    studie(nothing, null);
    await assert.rejects(week(), nothing);
  }
});

test("a week without lessons is still empty", async () => {
  studie(new GwtWriter().object(own("PersSkemaData", { "#19": list() })).toResponse(), null);
  assert.deepEqual(await week(), []);
  assert.equal(reports[0].state, "expected");
});

test("without the page, the lessons are searched for", async () => {
  // Like Studie+ sends it: the second date refers to what it shares with the first.
  const change = { SkemaNote2: `b ${known("SkemaNote2")}` };
  studie(answer(change), null);
  const days = await getWeek(cfg, MONDAY);
  assert.deepEqual(days.flatMap((d) => d.lessons.map((l) => l.start.getHours())), [8, 10, 12]);
  assert.ok(days.every((d) => d.guessed));
  assert.equal(reports[0].state, "guessed");
});

test("names are only given when there is no doubt", () => {
  const names = (known: string, current: string) => formatToText(adapt(textToFormat(known), textToFormat(current)));
  assert.equal(names("a:s b:i", "s s i"), "s s b:i");
  assert.equal(names("a:s b:i c:s", "i s"), "b:i c:s");
  assert.equal(names("a:s b:s", "s"), "s");
  assert.equal(names("a:o.UDate b:o.Integer", "o.Integer o.UDate o.Integer"), "o.Integer a:o.UDate b:o.Integer");
});

test("the values of an enum are known by name", async () => {
  const change = { AfleveringStatus: "=KLADDE,AABEN,LAAST,RETTET,AFVIST,AFVISTRETTET" };
  const status = typeName("AfleveringStatus").replace(/\d+$/, CHANGED);
  learn(status, textToFormat(change.AfleveringStatus));
  const assignment = (ordinal: number) => own("Aflevering", {
    id: integer(ordinal), status: o(status, { ordinal }), assignment: own("OpgaveElev", { title: "Essay", id: 1 }),
  });
  const text = new GwtWriter().object(list(assignment(1), assignment(2), assignment(0))).toResponse();
  forgetLearned();
  studie(text, pageProgram(pageFormats(change)));
  assert.deepEqual((await getAssignments(cfg)).map((a) => a.status), ["open", "handedIn", "open"]);

  // Sent back as it came.
  const reader = new GwtReader(text.slice(4));
  assert.equal(new GwtWriter().object(reader.object()).toResponse(), text);
});

test("an assignment without its deadline isn't shown as one that has none", async () => {
  const change = { OpgaveElev: known("OpgaveElev").replace("deadline:o.UDate ", "") };
  const type = typeName("OpgaveElev").replace(/\d+$/, CHANGED);
  learn(type, textToFormat(change.OpgaveElev));
  const text = new GwtWriter().object(list(own("Aflevering", { id: integer(1), assignment: o(type, { title: "Essay", id: 1 }) }))).toResponse();
  forgetLearned();
  studie(text, pageProgram(pageFormats(change)));
  await assert.rejects(getAssignments(cfg), /no longer has: deadline/);
});

test("a teacher is found under the id that was asked for, also if the record has another", () => {
  const teacher = own("Medarbejder", { id: integer(110000), firstName: "Tea", lastName: "Teacher", initials: "tt", "#12": "", "#13": integer(0) });
  const text = new GwtWriter().object(own("MedaSkemaData", { "#4": map(integer(1900), teacher) })).toResponse();
  assert.deepEqual({ ...decodeTeacher(text, 1900) }, { id: 1900, initials: "tt", name: "Tea Teacher" });
  assert.equal(decodeTeacher(text, 1901), null);
});
