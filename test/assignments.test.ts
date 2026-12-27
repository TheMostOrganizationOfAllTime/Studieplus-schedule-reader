import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  acceptInvitation, canChange, createGroup, freeFileName, getAssignments, getFiles, getFileUrl, getFreeStudents, getGroupStatus,
  isValidGroupName, leaveGroup, renameFile, setInvited, uploadFile, type Assignment,
} from "../lib/assignments.ts";
import { GwtObject, GwtWriter, longToText, textToLong, typeName, type GwtValue } from "../lib/gwt.ts";
import { RefusedError } from "../lib/program.ts";
import type { Config } from "../lib/types.ts";

const cfg = { instnr: "1", utoken: "token", permutation: "", strongName: "" } as Config;
const OPGAVE = "https://all.studieplus.dk/opgave/opgave/";
const opgave = (rest: string) =>
  `|${OPGAVE}|CDC73E80BB28ACADA6031BDF0859DF03|dk.uddata.services.interfaces.OpgaveService|${rest}`;
const ressource = (rest: string) =>
  `|${OPGAVE}|7BDAD68D62AEDE8123742853F43E426C|dk.uddata.services.interfaces.RessourceService|${rest}`;

// ───────────────────────── a stand-in for Studie+ ─────────────────────────

interface Call {
  url: string;
  body: string;
  headers: Record<string, string>;
}
const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

/** Answers the calls one by one, and returns them. */
function studie(...answers: (string | Response)[]): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, body: String(init.body ?? ""), headers: init.headers as Record<string, string> });
    const answer = answers.shift();
    assert.ok(answer !== undefined, `unexpected call: ${init.body ?? url}`);
    return typeof answer === "string" ? new Response(answer) : answer;
  }) as typeof fetch;
  return calls;
}

const NOTHING = "//OK[[],0,7]";
const ok = (value: GwtValue) => new GwtWriter().object(value).toResponse();
const o = (type: string, fields: Record<string, GwtValue> = {}) => new GwtObject(typeName(type), fields);
const listOf = (...items: GwtValue[]) => new GwtObject(typeName("ArrayList"), {}, items);
const integer = (value: number) => o("Integer", { value });
const text = (value: string) => new GwtObject(typeName("String"), { value });
const time = (year: number, month: number, day: number, hour: number, minute: number) =>
  o("UDate", { marker: "UDate:", year: year - 1900, month: month - 1, day, hour, minute, second: 0 });
const student = (id: number, firstName: string, lastName: string) =>
  o("Elev", { id: integer(id), firstName, lastName, role: o("RolleType", { ordinal: 1 }) });
const group = (id: number, name: string, members: GwtObject[], invited: GwtObject[] = []) =>
  o("Gruppe", { id, name, members: listOf(...members), invited: listOf(...invited), assignmentId: 50 });

const teacher = o("Medarbejder", { firstName: "Tea", lastName: "Teacher", id: integer(3) });
const assignment = (id: number, title: string, own: Record<string, GwtValue> = {}, shared: Record<string, GwtValue> = {}) =>
  o("Aflevering", {
    id: integer(id),
    filesId: id * 10,
    student: student(1, "Stu", "Dent"),
    status: o("AfleveringStatus", { ordinal: 0 }),
    feedback: o("AfleveringBedoemmelse", { filesId: 0 }),
    assignment: o("OpgaveElev", {
      id: 50, title, subject: "Dansk", className: "1a", description: "<p>Skriv</p>", studentTime: 2.5, timePool: 50,
      deadline: time(2026, 5, 15, 22, 0), teacher, filesId: 77, isGroup: false,
      evaluation: o("BedoemmelsesForm", { ordinal: 1 }), ...shared,
    }),
    ...own,
  });

const example = async (): Promise<Assignment> => {
  studie(ok(listOf(assignment(4, "Essay"))));
  return (await getAssignments(cfg))[0];
};

// ───────────────────────── tests ─────────────────────────

test("longs are written like Java's", () => {
  for (const [n, s] of [[0, "A"], [28, "c"], [64, "BA"], [1_700_000_000_000, "Yvz$oA"]] as const) {
    assert.equal(textToLong(longToText(n)), n);
    if (n < 100) assert.equal(longToText(n), s);
  }
});

test("the overview has everything about an assignment", async () => {
  const calls = studie(
    ok(
      listOf(
        assignment(4, "Essay"),
        assignment(
          5, "Rapport",
          {
            status: o("AfleveringStatus", { ordinal: 2 }),
            handedInAt: time(2026, 5, 1, 9, 5),
            feedback: o("AfleveringBedoemmelse", {
              filesId: 99, grade: "10", comment: 'Godt "arbejde"', at: time(2026, 5, 20, 8, 0), by: teacher,
            }),
          },
          { isGroup: true, unit: o("UndervisningsforloebResume", { title: "Romantik" }) },
        ),
      ),
    ),
  );
  const [open, evaluated] = await getAssignments(cfg);
  assert.equal(calls[0].url, "https://all.studieplus.dk/opgave/opgaveservice");
  assert.equal(calls[0].body, `7|0|4${opgave("getAlleAfleveringer")}|1|2|3|4|0|`);
  assert.equal(calls[0].headers.Cookie, "instnr=1; utoken=token");

  assert.deepEqual(open, {
    id: 4, assignmentId: 50, title: "Essay", subject: "Dansk", className: "1a", teacher: "Tea Teacher", unit: "",
    description: "<p>Skriv</p>", deadline: new Date(2026, 4, 15, 22, 0), closesAt: null, handedInAt: null,
    status: "open", evaluation: "sevenStep", isGroup: false, studentTime: 2.5, feedback: null,
    folders: { task: 77, own: 40, corrected: 0 },
  } satisfies Assignment);
  assert.equal(evaluated.status, "evaluated");
  assert.equal(evaluated.unit, "Romantik");
  assert.deepEqual(evaluated.feedback, {
    grade: "10", comment: 'Godt "arbejde"', by: "Tea Teacher", at: new Date(2026, 4, 20, 8, 0),
  });
  assert.equal(evaluated.folders.corrected, 99);
});

test("nothing can be changed after handing in or closing", async () => {
  const a = await example();
  const now = new Date(2026, 5, 1);
  assert.equal(canChange(a, now), true); // too late is still allowed
  assert.equal(canChange({ ...a, closesAt: new Date(2026, 4, 30) }, now), false);
  assert.equal(canChange({ ...a, status: "handedIn" }, now), false);
});

test("long texts arrive in pieces, and escaped", async () => {
  const answer = ok(listOf(assignment(4, "Essay"))).replace('"Essay"', String.raw`"\u003Cb\u003EEs"+"s\x61y \\ \"[1,2]\""`);
  studie(answer);
  assert.equal((await getAssignments(cfg))[0].title, '<b>Essay \\ "[1,2]"');
});

test("groups: create, invite, join and leave", async () => {
  const a = await example();
  const me = student(1, "Stu", "Dent");
  const status = (own: GwtValue, ...invitations: GwtValue[]) =>
    ok(o("PersGruppeStatus", { group: own, invitations: listOf(...invitations), p5: 50 }));

  let calls = studie(status(group(8, "a|b", [me], [student(2, "Kim", "Ny")])));
  const { own } = await createGroup(cfg, a, " a|b ");
  assert.equal(
    calls[0].body,
    `7|0|7${opgave("opretGruppe")}|I|java.lang.String/2004016611|a\\!b|1|2|3|4|2|5|6|50|7|`,
  );
  assert.deepEqual([own?.id, own?.name], [8, "a|b"]);
  assert.deepEqual(own?.members, [{ id: 1, name: "Stu Dent", firstName: "Stu", lastName: "Dent" }]);
  assert.deepEqual(own?.invited, [{ id: 2, name: "Kim Ny", firstName: "Kim", lastName: "Ny" }]);

  calls = studie(NOTHING, NOTHING);
  await setInvited(cfg, own!, [12, 13]);
  assert.match(
    calls[0].body,
    /\|opdaterInvitationer\|java\.util\.List\|dk\.uddata\.model\.opgave\.Gruppe\/3875012373\|java\.util\.ArrayList\/4159755760\|java\.lang\.Integer\/3438268394\|/,
  );
  assert.match(calls[0].body, /\|1\|2\|3\|4\|2\|5\|6\|7\|2\|8\|12\|8\|13\|6\|8\|/);
  await leaveGroup(cfg, own!);
  assert.equal(calls[1].body, `7|0|5${opgave("forladGruppe")}|I|1|2|3|4|1|5|8|`);

  studie(status(null, group(9, "Others", [student(2, "Kim", "Ny")])));
  const { own: none, invitations } = await getGroupStatus(cfg, a);
  assert.equal(none, null);
  calls = studie(NOTHING);
  await acceptInvitation(cfg, invitations[0]);
  // The group is sent back exactly as it came.
  const sent = new GwtWriter()
    .string(OPGAVE).string("CDC73E80BB28ACADA6031BDF0859DF03").string("dk.uddata.services.interfaces.OpgaveService")
    .string("accepterInvitation").int(1).string(typeName("Gruppe"))
    .object(group(9, "Others", [student(2, "Kim", "Ny")]));
  assert.equal(calls[0].body, sent.toRequest());
});

test("group names have a limit in bytes", () => {
  assert.equal(isValidGroupName("  "), false);
  assert.equal(isValidGroupName("12345678901234567890"), true);
  assert.equal(isValidGroupName("æ2345678901234567890"), false);
  assert.equal(isValidGroupName("æøåæøåæøåæ"), true);
});

const upload = (parts: number, partSize: number, url: string) =>
  ok(
    o("RessourceUpload", {
      headers: listMap("Origin", "https://all.studieplus.dk", "Content-Length", String(partSize)),
      parts, partSize, url, uploadId: "up~1",
    }),
  );
const listMap = (...items: string[]) => new GwtObject(typeName("HashMap"), {}, items.map(text));
const created = (id: number) => ok(o("Ressource", { id, name: "x", kind: o("Ressource$Type", { ordinal: 0 }) }));

const source = (name: string, content: string) => ({
  name,
  size: content.length,
  md5: "bWQ1",
  read: async (offset: number, length: number) =>
    new Uint8Array(new TextEncoder().encode(content.slice(offset, offset + length))),
});

test("a file is uploaded in the pieces Studie+ asks for", async () => {
  const a = await example();
  const calls = studie(created(600), upload(2, 3, "https://s/1"), upload(2, 2, "https://s/2"), NOTHING);
  const parts: unknown[] = [];
  const progress: number[] = [];
  await uploadFile(cfg, a, source("test.txt", "hello"), async (url, headers, body) => {
    parts.push([url, headers, new TextDecoder().decode(body)]);
    return `"tag${parts.length}"`;
  }, (f) => progress.push(f));

  const origin = { Origin: "https://all.studieplus.dk" };
  assert.deepEqual(parts, [["https://s/1", origin, "hel"], ["https://s/2", origin, "lo"]]);
  assert.deepEqual(progress, [0.6, 1]);
  const S = "java.lang.String/2004016611";
  assert.deepEqual(calls.map((c) => c.body), [
    `7|0|9${ressource("opretRessource")}|dk.uddata.model.ressourcer.Ressource$Type/2909541113|${S}|dk.uddata.model.ressourcer.RessourceKey/785242658|test.txt|dk.uddata.model.ressourcer.RessourceObjektType/3745084519|1|2|3|4|3|5|6|7|5|0|8|7|40|9|6|`,
    `7|0|8${ressource("opretRessourceUpload")}|I|J|${S}|bWQ1|1|2|3|4|3|5|6|7|600|F|8|`,
    `7|0|8${ressource("hentRessourceUploadFortsat")}|I|J|${S}|up~1|1|2|3|4|4|5|6|7|5|600|F|8|2|`,
    `7|0|11${ressource("afslutRessourceUpload")}|I|${S}|java.util.List|up~1|java.util.ArrayList/4159755760|"tag1"|"tag2"|1|2|3|4|3|5|6|7|600|8|9|2|6|10|6|11|`,
  ]);
});

test("a failed upload doesn't leave an empty file behind", async () => {
  const a = await example();
  const calls = studie(created(600), upload(1, 5, "https://s/1"), NOTHING);
  await assert.rejects(uploadFile(cfg, a, source("test.txt", "hello"), async () => null));
  assert.equal(calls[2].body, `7|0|5${ressource("sletRessource")}|I|1|2|3|4|1|5|600|`);
});

test("files are listed, opened and renamed", async () => {
  const a = await example();
  const kind = (ordinal: number) => o("Ressource$Type", { ordinal });
  let calls = studie(
    ok(listOf(o("Ressource", { id: 1, name: "a.pdf", kind: kind(0) }), o("Ressource", { id: 2, name: "Side", kind: kind(2) }))),
  );
  const files = await getFiles(cfg, a, "task");
  assert.deepEqual(files, [{ id: 1, name: "a.pdf", kind: "file" }, { id: 2, name: "Side", kind: "link" }]);
  assert.match(calls[0].body, /\|1\|2\|3\|4\|1\|5\|5\|77\|6\|5\|$/);

  calls = studie('//OK[1,["https://s/a.pdf?x=1"],0,7]', NOTHING, '//OK[1,["javascript:alert(1)"],0,7]');
  assert.equal(await getFileUrl(cfg, files[0]), "https://s/a.pdf?x=1");
  await renameFile(cfg, 1, "b.pdf");
  assert.equal(calls[1].body, `7|0|7${ressource("retRessourceNavn")}|I|java.lang.String/2004016611|b.pdf|1|2|3|4|2|5|6|1|7|`);
  await assert.rejects(getFileUrl(cfg, files[1]), RefusedError);
});

test("file names are made acceptable and unique", () => {
  assert.equal(freeFileName("a.pdf", []), "a.pdf");
  assert.equal(freeFileName("a.pdf", ["A.pdf", "a_1.pdf"]), "a_2.pdf");
  assert.equal(freeFileName('1/2: "x"?.txt', []), "1_2_ _x__.txt");
  assert.equal(freeFileName("noter", ["noter"]), "noter_1");
});

test("what Studie+ says when it refuses is passed on", async () => {
  const a = await example();
  studie(`//EX[2,1,["dk.uddata.X/123","Gruppen er lukket"],0,7]`);
  await assert.rejects(createGroup(cfg, a, "x"), (e) => e instanceof RefusedError && e.message === "Gruppen er lukket");
});

test("a new version of Studie+ is found by itself", async () => {
  const a = await example();
  const permutation = "0123456789ABCDEF0123456789ABCDEF";
  const [one, two] = ["1", "2"].map((c) => c.repeat(32));
  const calls = studie(
    new Response("", { status: 500 }),
    `var x='${permutation}',y='.cache.js'`,
    String.raw`call(this,p6(),\'opgaveservice\',\'${one}\',a)}call(this,p6(),\'ressourceservice\',\'${two}\',b)`,
    NOTHING,
    NOTHING,
  );
  await leaveGroup(cfg, { id: 8 } as never);
  assert.deepEqual(calls.slice(1, 3).map((c) => c.url), [`${OPGAVE}opgave.nocache.js`, `${OPGAVE}${permutation}.cache.js`]);
  assert.ok(calls[3].body.includes(one));
  assert.equal(calls[3].headers["X-GWT-Permutation"], permutation);
  await renameFile(cfg, 1, "x");
  assert.ok(calls[4].body.includes(two));

  // The version is right, so it was something else.
  studie(
    new Response("", { status: 500 }), `'${permutation}'`, `'opgaveservice','${one}','ressourceservice','${two}'`,
  );
  await assert.rejects(getGroupStatus(cfg, a), /HTTP 500/);
});

test("the last name is the fifth thing Studie+ says about a person", async () => {
  const a = await example();
  // In the order of Studie+'s own program: id 7, "Ny" fifth and "Kim" eighth.
  const own = Array(19).fill(0);
  const values = [1, 1, 2, ...own, 0, 5, 7, 0, 0, 3, 0, 0, 4, ...Array(18).fill(0)];
  studie(`//OK[${values.reverse().join(",")},${JSON.stringify([
    typeName("ArrayList"), typeName("Elev"), "Ny", "Kim", typeName("Integer"),
  ])},0,7]`);
  assert.deepEqual(await getFreeStudents(cfg, a), [{ id: 7, name: "Kim Ny", firstName: "Kim", lastName: "Ny" }]);
});
