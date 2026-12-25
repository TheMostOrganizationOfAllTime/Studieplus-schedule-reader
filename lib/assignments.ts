// Assignments ("opgaver") in Studie+: the overview, groups and files. Platform-neutral, like apiCore.ts.
// Only possible with a personal login, so the class server doesn't use it.
//
// Handing an assignment in can't be taken back, and is left out on purpose.

import { HOST, post, timeoutSignal, type Endpoint } from "./apiCore.ts";
import { buildRequest, GwtObject, GwtReader, typeName, type GwtValue, type GwtWriter } from "./gwt.ts";
import { ScheduleError, type Config } from "./types.ts";

const BASE = `${HOST}/opgave/opgave/`;
/** Unlike the schedule's, these services aren't below the module's own address. */
const SERVICE_BASE = `${HOST}/opgave/`;

const SERVICES = {
  opgaveservice: "dk.uddata.services.interfaces.OpgaveService",
  ressourceservice: "dk.uddata.services.interfaces.RessourceService",
};
type Service = keyof typeof SERVICES;

/** What Studie+ checks to see that a call comes from its current version. See findVersion. */
export interface Version {
  permutation: string;
  strongNames: Record<Service, string>;
}

let version: Version = {
  permutation: "88F967703C830CD414D9604908399A64",
  strongNames: {
    opgaveservice: "CDC73E80BB28ACADA6031BDF0859DF03",
    ressourceservice: "7BDAD68D62AEDE8123742853F43E426C",
  },
};

// ───────────────────────── what an assignment is ─────────────────────────

/** In Studie+'s order. "rejected" is sent back without an evaluation, "rejectedEvaluated" with one. */
const STATUSES = ["open", "handedIn", "evaluated", "rejected", "rejectedEvaluated"] as const;
export type Status = (typeof STATUSES)[number];

const EVALUATIONS = ["passFail", "sevenStep", "letters", "oral", "written", "ib", "none"] as const;
export type Evaluation = (typeof EVALUATIONS)[number];

export interface Assignment {
  /** The student's own copy of the assignment ("aflevering"). */
  id: number;
  /** The assignment itself, the same for the whole class. Groups belong to this one. */
  assignmentId: number;
  title: string;
  subject: string;
  className: string;
  teacher: string;
  /** The course unit ("forløb") it belongs to. */
  unit: string;
  /** HTML, see richText.ts. */
  description: string;
  deadline: Date | null;
  /** After this nothing can be changed. Usually not set: then it can be handed in too late. */
  closesAt: Date | null;
  handedInAt: Date | null;
  status: Status;
  evaluation: Evaluation;
  isGroup: boolean;
  /** Hours */
  studentTime: number;
  feedback: { grade: string; comment: string; by: string; at: Date | null } | null;
  /** Where its files are, 0 if there is no such place. */
  folders: Record<FolderKind, number>;
}

/** "task" is from the teacher, "own" is what the student uploads, "corrected" is what the teacher sends back. */
export type FolderKind = "task" | "own" | "corrected";
const FOLDER_TYPES: Record<FolderKind, number> = { task: 5, own: 6, corrected: 7 };

export interface Person {
  id: number;
  /** Both names together. */
  name: string;
  firstName: string;
  lastName: string;
}

export interface Group {
  id: number;
  name: string;
  members: Person[];
  /** Asked to join, but haven't answered. */
  invited: Person[];
  /** As Studie+ sent it, because some calls want all of it back. */
  source: GwtObject;
}

export interface GroupStatus {
  own: Group | null;
  /** Groups that have invited you. */
  invitations: Group[];
}

export interface Resource {
  id: number;
  name: string;
  kind: "file" | "note" | "link";
}

/** Whether files and groups can still be changed. */
export const canChange = (a: Assignment, now = new Date()): boolean =>
  a.status === "open" && (!a.closesAt || a.closesAt > now);

// ───────────────────────── from Studie+'s objects ─────────────────────────

const obj = (v: GwtValue | undefined): GwtObject | null => (v instanceof GwtObject ? v : null);
const str = (v: GwtValue | undefined): string => (typeof v === "string" ? v.trim() : "");
const num = (v: GwtValue | undefined): number =>
  typeof v === "number" ? v : typeof obj(v)?.fields.value === "number" ? (obj(v)!.fields.value as number) : 0;
const list = (v: GwtValue | undefined): GwtObject[] =>
  obj(v)?.items.filter((i): i is GwtObject => i instanceof GwtObject) ?? [];

/** Studie+ sends the time on the clock at the school. */
function date(v: GwtValue | undefined): Date | null {
  const f = obj(v)?.fields;
  if (!f || f.year === undefined) return null;
  return new Date(1900 + num(f.year), num(f.month), num(f.day), num(f.hour), num(f.minute), num(f.second));
}

const nameOf = (v: GwtValue | undefined): string => {
  const f = obj(v)?.fields;
  return f ? `${str(f.firstName)} ${str(f.lastName)}`.trim() : "";
};
const person = (o: GwtObject): Person => ({
  id: num(o.fields.id),
  name: nameOf(o),
  firstName: str(o.fields.firstName),
  lastName: str(o.fields.lastName),
});

function toAssignment(o: GwtObject): Assignment {
  const own = o.fields;
  const shared = obj(own.assignment)?.fields;
  if (!shared) throw new ScheduleError("Studie+ sent an assignment without its details.");
  const status = STATUSES[num(obj(own.status)?.fields.ordinal)];
  const evaluated = status === "evaluated" || status === "rejectedEvaluated";
  const feedback = obj(own.feedback)?.fields;
  return {
    id: num(own.id),
    assignmentId: num(shared.id),
    title: str(shared.title),
    subject: str(shared.subject),
    className: str(shared.className),
    teacher: nameOf(shared.teacher),
    unit: str(obj(shared.unit)?.fields.title),
    description: str(shared.description),
    deadline: date(shared.deadline),
    closesAt: date(shared.closesAt),
    handedInAt: date(own.handedInAt),
    status,
    evaluation: EVALUATIONS[obj(shared.evaluation) ? num(obj(shared.evaluation)!.fields.ordinal) : 6],
    isGroup: shared.isGroup === true,
    studentTime: num(shared.studentTime),
    feedback:
      evaluated && feedback
        ? { grade: str(feedback.grade), comment: str(feedback.comment), by: nameOf(feedback.by), at: date(feedback.at) }
        : null,
    folders: {
      task: num(shared.filesId),
      own: num(own.filesId),
      corrected: evaluated ? num(feedback?.filesId) : 0,
    },
  };
}

const toGroup = (o: GwtObject): Group => ({
  id: num(o.fields.id),
  name: str(o.fields.name),
  members: list(o.fields.members).map(person),
  invited: list(o.fields.invited).map(person),
  source: o,
});

const toStatus = (o: GwtObject | null): GroupStatus => ({
  own: obj(o?.fields.group) ? toGroup(obj(o!.fields.group)!) : null,
  invitations: list(o?.fields.invitations).map(toGroup),
});

const toResource = (o: GwtObject): Resource => ({
  id: num(o.fields.id),
  name: str(o.fields.name),
  kind: (["file", "note", "link"] as const)[num(obj(o.fields.kind)?.fields.ordinal)],
});

// ───────────────────────── calling Studie+ ─────────────────────────

/** Studie+ understood the call but refused it. The message is Studie+'s own, or empty. */
export class RefusedError extends Error {}

async function call(
  cfg: Config,
  service: Service,
  method: string,
  types: string[],
  write: (w: GwtWriter) => void = () => {},
): Promise<GwtReader> {
  const send = () => {
    const endpoint: Endpoint = { url: SERVICE_BASE + service, base: BASE, permutation: version.permutation };
    return post(
      cfg,
      buildRequest(BASE, version.strongNames[service], SERVICES[service], method, types, write),
      0,
      endpoint,
    );
  };

  let text: string | null = null;
  let failure: unknown = null;
  try {
    text = await send();
  } catch (e) {
    if (!(e instanceof Error) || !e.message.startsWith("HTTP 500")) throw e;
    failure = e;
  }
  // Both mean the call wasn't carried out because Studie+ has a new version.
  if (text === null || text.includes("IncompatibleRemoteServiceException")) {
    const known = JSON.stringify(version);
    version = await findVersion(cfg);
    if (JSON.stringify(version) !== known) text = await send();
    else if (text === null) throw failure;
  }

  if (text.startsWith("//EX")) throw new RefusedError(new GwtReader(text.slice(4)).messages().join(" "));
  if (!text.startsWith("//OK"))
    throw new ScheduleError(`Studie+ did not answer the request:\n  ${text.slice(0, 300)}`);
  return new GwtReader(text.slice(4));
}

/** Reads from the assignment page's own program what the current version is. */
async function findVersion(cfg: Config): Promise<Version> {
  const get = async (file: string) => {
    try {
      const response = await fetch(BASE + file, {
        headers: { Cookie: `instnr=${cfg.instnr}; utoken=${cfg.utoken}` },
        credentials: "omit",
        signal: timeoutSignal(30_000),
      });
      return response.ok ? await response.text() : "";
    } catch (e) {
      throw new ScheduleError(`Could not reach Studie+: ${(e as Error).message}`);
    }
  };
  const permutation = /'([0-9A-F]{32})'/.exec(await get("opgave.nocache.js"))?.[1];
  if (!permutation) return version;
  const program = await get(`${permutation}.cache.js`);
  const strongName = (service: Service) =>
    new RegExp(String.raw`${service}[\\'",\s]+([0-9A-F]{32})`).exec(program)?.[1] ?? version.strongNames[service];
  return {
    permutation,
    strongNames: {
      opgaveservice: strongName("opgaveservice"),
      ressourceservice: strongName("ressourceservice"),
    },
  };
}

const STRING = typeName("String");
const INTEGER = typeName("Integer");
const GROUP = typeName("Gruppe");
const KEY = typeName("RessourceKey");

const enumValue = (name: string, ordinal: number) => new GwtObject(typeName(name), { ordinal });
const folderKey = (kind: FolderKind, id: number) =>
  new GwtObject(KEY, { id, kind: enumValue("RessourceObjektType", FOLDER_TYPES[kind]) });

// ───────────────────────── the overview ─────────────────────────

export async function getAssignments(cfg: Config): Promise<Assignment[]> {
  const answer = await call(cfg, "opgaveservice", "getAlleAfleveringer", []);
  return list(answer.object()).map(toAssignment);
}

export async function getAssignment(cfg: Config, id: number): Promise<Assignment> {
  const found = (await call(cfg, "opgaveservice", "getAflevering", ["I"], (w) => w.int(id))).object();
  if (!found) throw new RefusedError("");
  return toAssignment(found);
}

// ───────────────────────── groups ─────────────────────────

/** Studie+ allows 20 bytes, and æ, ø and å take two. */
export function isValidGroupName(name: string): boolean {
  const bytes = encodeURIComponent(name.trim().replace(/[\ud800-\udfff]/g, "??")).replace(/%../g, "x").length;
  return bytes > 0 && bytes <= 20;
}

export async function getGroupStatus(cfg: Config, a: Assignment): Promise<GroupStatus> {
  const answer = await call(cfg, "opgaveservice", "getPersGruppeStatus", ["I"], (w) => w.int(a.assignmentId));
  return toStatus(answer.object());
}

export async function createGroup(cfg: Config, a: Assignment, name: string): Promise<GroupStatus> {
  const answer = await call(cfg, "opgaveservice", "opretGruppe", ["I", STRING], (w) =>
    w.int(a.assignmentId).string(name.trim()),
  );
  return toStatus(answer.object());
}

export async function leaveGroup(cfg: Config, group: Group): Promise<void> {
  await call(cfg, "opgaveservice", "forladGruppe", ["I"], (w) => w.int(group.id));
}

/** Joins a group that has invited you. */
export async function acceptInvitation(cfg: Config, group: Group): Promise<void> {
  await call(cfg, "opgaveservice", "accepterInvitation", [GROUP], (w) => w.object(group.source));
}

/** Students that can be invited: the ones without a group. Those that are already invited can be among them. */
export async function getFreeStudents(cfg: Config, a: Assignment): Promise<Person[]> {
  const answer = await call(cfg, "opgaveservice", "getFrieElever", ["I"], (w) => w.int(a.assignmentId));
  return list(answer.object()).map(person);
}

/** Makes `students` the ones that are invited: Studie+ withdraws the invitations of anyone who isn't there. */
export async function setInvited(cfg: Config, group: Group, students: number[]): Promise<void> {
  const ids = new GwtObject(typeName("ArrayList"), {}, students.map((value) => new GwtObject(INTEGER, { value })));
  await call(cfg, "opgaveservice", "opdaterInvitationer", ["java.util.List", GROUP], (w) =>
    w.object(ids).object(group.source),
  );
}

// ───────────────────────── files ─────────────────────────

export async function getFiles(cfg: Config, a: Assignment, kind: FolderKind): Promise<Resource[]> {
  if (!a.folders[kind]) return [];
  const answer = await call(cfg, "ressourceservice", "findRessourcerPerContainer", [KEY], (w) =>
    w.object(folderKey(kind, a.folders[kind])),
  );
  return list(answer.object()).map(toResource);
}

/** The address of a file (it only works for a few minutes) or of the page a link goes to. */
export async function getFileUrl(cfg: Config, file: Resource): Promise<string> {
  const answer =
    file.kind === "link"
      ? await call(cfg, "ressourceservice", "hentRessourceUrlText", ["I"], (w) => w.int(file.id))
      : await call(cfg, "ressourceservice", "hentRessourceUrl", ["I", STRING], (w) => w.int(file.id).string(""));
  const url = new URL(answer.string() ?? "", BASE).href;
  if (!/^https?:\/\//.test(url)) throw new RefusedError("");
  return url;
}

export async function renameFile(cfg: Config, id: number, name: string): Promise<void> {
  await call(cfg, "ressourceservice", "retRessourceNavn", ["I", STRING], (w) => w.int(id).string(name));
}

export async function deleteFile(cfg: Config, id: number): Promise<void> {
  await call(cfg, "ressourceservice", "sletRessource", ["I"], (w) => w.int(id));
}

/** The name with what Studie+ doesn't allow replaced, and a number added if it is already `taken`. */
export function freeFileName(name: string, taken: string[]): string {
  const clean = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || "_";
  const dot = clean.lastIndexOf(".") > 0 ? clean.lastIndexOf(".") : clean.length;
  const used = new Set(taken.map((t) => t.toLowerCase()));
  let free = clean;
  for (let n = 1; used.has(free.toLowerCase()); n++) free = `${clean.slice(0, dot)}_${n}${clean.slice(dot)}`;
  return free;
}

export interface UploadSource {
  name: string;
  size: number;
  /** Of the whole file, in base 64. */
  md5: string;
  read: (offset: number, length: number) => Promise<Uint8Array<ArrayBuffer>>;
}

/** Sends one piece to the storage behind Studie+ and returns the ETag header of its answer. */
export type SendPart = (
  url: string,
  headers: Record<string, string>,
  body: Uint8Array<ArrayBuffer>,
) => Promise<string | null>;

/** Puts a file in the student's own folder. That doesn't hand the assignment in. */
export async function uploadFile(
  cfg: Config,
  a: Assignment,
  source: UploadSource,
  sendPart: SendPart,
  onProgress: (fraction: number) => void = () => {},
): Promise<void> {
  const created = await call(
    cfg, "ressourceservice", "opretRessource", [typeName("Ressource$Type"), STRING, KEY],
    (w) => w.object(enumValue("Ressource$Type", 0)).string(source.name).object(folderKey("own", a.folders.own)),
  );
  const id = num(created.object()?.fields.id);
  if (!id) throw new RefusedError("");

  try {
    let part = (
      await call(cfg, "ressourceservice", "opretRessourceUpload", ["I", "J", STRING], (w) =>
        w.int(id).long(source.size).string(source.md5),
      )
    ).object()?.fields;
    const uploadId = str(part?.uploadId);
    const count = num(part?.parts);
    const tags: string[] = [];
    for (let sent = 0; tags.length < count; ) {
      if (tags.length > 0) {
        part = (
          await call(cfg, "ressourceservice", "hentRessourceUploadFortsat", ["I", "J", STRING, "I"], (w) =>
            w.int(id).long(source.size).string(uploadId).int(tags.length + 1),
          )
        ).object()?.fields;
      }
      const url = str(part?.url);
      const length = num(part?.partSize);
      if (!url.startsWith("https://")) throw new RefusedError("");
      const tag = await sendPart(url, partHeaders(obj(part?.headers)), await source.read(sent, length));
      if (!tag) throw new ScheduleError("The file storage did not accept the file.");
      tags.push(tag);
      sent += length;
      onProgress(source.size ? sent / source.size : 1);
    }
    const all = new GwtObject(
      typeName("ArrayList"), {}, tags.map((value) => new GwtObject(STRING, { value })),
    );
    await call(cfg, "ressourceservice", "afslutRessourceUpload", ["I", STRING, "java.util.List"], (w) =>
      w.int(id).string(uploadId).object(all),
    );
  } catch (e) {
    // Otherwise a file without anything in it stays behind.
    await deleteFile(cfg, id).catch(() => {});
    throw e;
  }
}

/** The address is signed together with these. The length is added by whatever sends the request. */
function partHeaders(map: GwtObject | null): Record<string, string> {
  const texts = list(map).map((o) => str(o.fields.value));
  const headers: Record<string, string> = {};
  for (let i = 0; i + 1 < texts.length; i += 2)
    if (!/^(content-length|host)$/i.test(texts[i])) headers[texts[i]] = texts[i + 1];
  return headers;
}
