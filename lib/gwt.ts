// Reads and writes GWT-RPC, the format every Studie+ service speaks.
//
// A response looks like  //OK[ ...values..., ["string table"...], 0, 7 ]  and is read from the back. A value
// says what type it has by pointing into the string table ("java.lang.Integer/3438268394"), and then follow
// that type's fields in a fixed order. decoder.ts gets by with looking for patterns, but objects that have
// to be sent back must be read completely, so here every type that can occur is described.

import { ScheduleError } from "./types.ts";

/** One object as Studie+ sent it. `type` includes the checksum that changes when the type's fields change. */
export class GwtObject {
  readonly type: string;
  readonly fields: Record<string, GwtValue>;
  readonly items: GwtValue[];

  constructor(type: string, fields: Record<string, GwtValue> = {}, items: GwtValue[] = []) {
    this.type = type;
    this.fields = fields;
    this.items = items;
  }
}

export type GwtValue = GwtObject | string | number | boolean | null;

/** The fields of a type, in the order they are sent, as "name:kind".
 *  Kinds: o = object, s = string, i = whole number, d = decimal number, b = yes/no, l = long. */
type Fields = [name: string, kind: string][];
const fields = (spec: string): Fields =>
  spec.trim().split(/\s+/).map((f) => f.split(":") as [string, string]);

// Fields nobody needs are only numbered: they still have to be read to get to the next one.
const USER =
  "u1:o id:o u3:s u4:o lastName:s u6:s u7:o firstName:s u9:s u10:o u11:o initials:s u13:s u14:o u15:o " +
  "u16:o u17:o u18:o u19:o role:o u21:o u22:o u23:s u24:s u25:s u26:s";

const TYPES: Record<string, Fields> = Object.fromEntries(
  Object.entries({
    "java.lang.Integer/3438268394": "value:i",
    "java.lang.Double/858496421": "value:d",
    "java.lang.Boolean/476441737": "value:b",
    "java.util.Date/3385151746": "time:l",
    "java.sql.Date/730999118": "time:l",
    "java.sql.Timestamp/3040052672": "time:l nanos:i",
    "dk.uddata.gwt.comm.shared.UDate/2314285719":
      "marker:s year:i month:i day:i hour:i minute:i second:i",
    "dk.uddata.gwt.comm.shared.user.RolleType/3581769507": "ordinal:i",
    "dk.uddata.model.bruger.Elev/1380547595":
      "e1:o e2:o e3:b e4:o e5:i e6:i e7:s e8:o e9:o e10:b e11:o e12:s e13:o e14:s e15:s e16:o e17:b e18:s e19:o " +
      USER,
    "dk.uddata.model.bruger.Medarbejder/2058628006": "m1:o m2:i m3:i m4:s " + USER,
    "dk.uddata.model.opgave.Aflevering/2377986334":
      "handedInAt:o feedback:o a3:o filesId:i student:o group:o a7:b a8:b id:o assignment:o status:o a12:b a13:o",
    "dk.uddata.model.opgave.AfleveringBedoemmelse/2931321670":
      "filesId:i absence:o grade:s comment:s b5:i at:o by:o",
    "dk.uddata.model.opgave.AfleveringStatus/3020807409": "ordinal:i",
    "dk.uddata.model.opgave.BedoemmelsesForm/586280939": "ordinal:i",
    "dk.uddata.model.opgave.OpgaveElev/3004648144":
      "deadline:o o2:i className:s evaluation:o description:s studentTime:d timePool:d opensAt:o closesAt:o " +
      "id:i teacher:o filesId:i o13:i subject:s isGroup:b title:s unit:o o18:o o19:o o20:b",
    "dk.uddata.model.opgave.Gruppe/3875012373": "id:i invited:o members:o name:s assignmentId:i",
    "dk.uddata.model.opgave.PersGruppeStatus/2373707534": "p1:b group:o p3:b invitations:o p5:i",
    "dk.uddata.model.opgave.EdwordPlagiattjek/1443740913":
      "e1:s e2:s e3:l e4:o e5:o e6:s e7:l e8:s e9:s e10:l e11:s e12:s e13:o e14:l e15:s",
    "dk.uddata.model.opgave.EdwordPlagiattjek$PlagiattjekState/2912447354": "ordinal:i",
    "dk.uddata.model.opgave.EdwordPlagiattjek$SystemState/4141943264": "ordinal:i",
    "dk.uddata.model.opgave.UrkundPlagiattjek/1131744424":
      "u1:s u2:s u3:s u4:o u5:o u6:o u7:i u8:o u9:i u10:s u11:s u12:o u13:o u14:s u15:i u16:s u17:s u18:o u19:s u20:s",
    "dk.uddata.model.opgave.UrkundPlagiattjek$UDDATA_STATE/3364888357": "ordinal:i",
    "dk.uddata.model.undervisningsplan.UndervisningsforloebResume/2641461256": "title:s u2:o u3:o",
    "dk.uddata.model.ressourcer.Ressource/2690046949": "r1:i name:s id:i r4:s kind:o",
    "dk.uddata.model.ressourcer.Ressource$Type/2909541113": "ordinal:i",
    "dk.uddata.model.ressourcer.RessourceKey/785242658": "id:i kind:o",
    "dk.uddata.model.ressourcer.RessourceObjektType/3745084519": "ordinal:i",
    "dk.uddata.model.ressourcer.RessourceUpload/2657137291":
      "headers:o parts:i partSize:l url:s u5:i uploadId:s",
    // Your own schedule. Only its beginning: the lessons come after this, and decoder.ts reads those.
    "dk.uddata.model.skema.PersSkemaData/2623342155":
      "reasonTypes:o p2:o p3:o p4:o p5:o absences:o p7:o p8:o p9:i p10:i p11:i p12:i p13:i p14:o p15:b p16:i p17:i " +
      "p18:o students:o",
    "dk.uddata.model.bruger.Skemaelev/1918340907": "s1:o s2:o s3:o lastName:s s5:o firstName:s id:o initials:s s9:s",
    "dk.uddata.model.skema.Aarstyp/3436335387": "kind:o id:o usableBy:i t4:o name:s inactive:b t7:o",
    "dk.uddata.model.skema.Aarstyp$AarsagsType/1185577946": "ordinal:i",
    "dk.uddata.model.skema.Aarstyp$AmuKode/1890370738": "ordinal:i",
    "dk.uddata.model.skema.Aarstyp$Status/2076508582": "ordinal:i",
    "dk.uddata.model.skema.Frava/3783712898":
      "type:o id:i student:o changedAt:o f5:s f6:s to:o from:o status:o text:s",
    "dk.uddata.model.skema.Frava$Status/90299290": "ordinal:i",
    "dk.uddata.model.skema.Frareg/1291651799": "r1:i r2:i r3:i r4:o",
    "dk.uddata.model.skema.Frareg$Status/15407941": "ordinal:i",
    "dk.uddata.model.skema.Fraver/3718962541": "f1:o f2:i f3:i f4:o f5:o f6:i f7:s f8:s f9:i f10:o",
    "dk.uddata.model.skema.Fraver$Status/768439696": "ordinal:i",
    "dk.uddata.model.skema.Fravk/3596276343": "k1:s k2:s k3:s k4:o k5:o",
    "dk.uddata.model.skema.Fravk$FravkStatus/1669850998": "ordinal:i",
  }).map(([type, spec]) => [type, fields(spec)]),
);

/** Types that hold a list. The items follow after how many there are. */
const LISTS = new Set([
  "java.util.ArrayList/4159755760",
  "java.util.Arrays$ArrayList/2507071751",
  "java.util.LinkedList/3953877921",
  "java.util.HashMap/1797211028", // key, value, key, value...
]);
const EMPTY_LIST = "java.util.Collections$EmptyList/4157118744";
const SINGLETON_LIST = "java.util.Collections$SingletonList/1586180994";
const STRING = "java.lang.String/2004016611";

/** The full name, with its checksum, of a type this file knows. */
export function typeName(shortName: string): string {
  const all = [...Object.keys(TYPES), ...LISTS, STRING];
  const found = all.find((t) => t.slice(0, t.indexOf("/")).split(".").pop() === shortName);
  if (!found) throw new Error(`Unknown type ${shortName}`);
  return found;
}

/** A Java long is sent as base 64, with $ and _ as the last two digits. */
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$_";

export function longToText(n: number): string {
  let text = "";
  do {
    text = DIGITS[n % 64] + text;
    n = Math.floor(n / 64);
  } while (n > 0);
  return text;
}

export function textToLong(text: string): number {
  // Negative numbers fill all 64 bits. Only dates before 1970 are, and those never matter here.
  let n = 0;
  for (const c of text) n = n * 64 + DIGITS.indexOf(c);
  return n;
}

// ───────────────────────── reading ─────────────────────────

/** Strings are sent as JavaScript, and long ones in pieces: "part 1"+"part 2". */
const PART = String.raw`"(?:[^"\\]|\\.)*"`;
const TOKENS = new RegExp(String.raw`${PART}(?:\+${PART})*|[\[\]]|[^\s,\[\]"]+`, "gs");

function unescape(token: string): string {
  return [...token.matchAll(new RegExp(PART, "gs"))]
    .map(([part]) =>
      part.slice(1, -1).replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/gs, (_, e: string) =>
        e.length > 1
          ? String.fromCharCode(parseInt(e.slice(1), 16))
          : ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "0": "\0" }[e] ?? e),
      ),
    )
    .join("");
}

export class GwtReader {
  private readonly values: string[] = [];
  private readonly table: string[] = [];
  private readonly seen: GwtObject[] = [];

  /** `text` is everything after //OK or //EX. */
  constructor(text: string) {
    let depth = 0;
    for (const [token] of text.matchAll(TOKENS)) {
      if (token === "[") depth++;
      else if (token === "]") depth--;
      else if (depth === 2) this.table.push(unescape(token));
      else this.values.push(token.startsWith('"') ? unescape(token) : token);
    }
    if (this.values.length < 2) throw new ScheduleError("The answer from Studie+ is incomplete.");
    this.values.length -= 2; // flags and version
  }

  private next(): string {
    const value = this.values.pop();
    if (value === undefined) throw new ScheduleError("The answer from Studie+ ended too early.");
    return value;
  }

  private number = () => Number(this.next());

  string(): string | null {
    const ref = this.number();
    return ref > 0 ? (this.table[ref - 1] ?? null) : null;
  }

  private field(kind: string): GwtValue {
    switch (kind) {
      case "o": return this.object();
      case "s": return this.string();
      case "b": return this.number() !== 0;
      case "l": return textToLong(this.next());
      default: return this.number();
    }
  }

  object(): GwtObject | null {
    const ref = this.number();
    if (ref < 0) return this.seen[-ref - 1]; // the same object as earlier in the answer
    const type = ref > 0 ? this.table[ref - 1] : null;
    if (!type) return null;

    const object = new GwtObject(type);
    this.seen.push(object); // before its fields, because those can hold objects too
    if (type === STRING) {
      const value = this.string();
      object.fields.value = value;
    } else if (LISTS.has(type)) {
      const count = this.number() * (type.startsWith("java.util.HashMap/") ? 2 : 1);
      for (let i = 0; i < count; i++) object.items.push(this.object());
    } else if (type === SINGLETON_LIST) {
      object.items.push(this.object());
    } else if (type !== EMPTY_LIST) {
      const known = TYPES[type];
      if (!known) throw new ScheduleError(`Studie+ sent something unknown: ${type}`);
      for (const [name, kind] of known) object.fields[name] = this.field(kind);
    }
    return object;
  }

  /** The texts in an //EX answer that were written for people. */
  messages(): string[] {
    return this.table.filter((s) => s && !/^[\w.$\[;]+\/\d+$/.test(s));
  }
}

// ───────────────────────── writing ─────────────────────────

/** `|` separates the values, so it can't be in a string as itself. */
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\!").replace(/\0/g, "\\0");

export class GwtWriter {
  private readonly table: string[] = [];
  private readonly values: (string | number)[] = [];
  private readonly seen = new Map<GwtObject, number>();

  int(n: number): this {
    this.values.push(n);
    return this;
  }

  long(n: number): this {
    this.values.push(longToText(n));
    return this;
  }

  string(s: string | null): this {
    if (s === null) return this.int(0);
    let i = this.table.indexOf(s);
    if (i === -1) i = this.table.push(s) - 1;
    return this.int(i + 1);
  }

  object(value: GwtValue): this {
    if (value === null) return this.int(0);
    if (!(value instanceof GwtObject)) throw new Error("Only objects have a type");
    const before = this.seen.get(value);
    if (before !== undefined) return this.int(-before - 1);
    this.seen.set(value, this.seen.size);
    this.string(value.type);

    if (value.type === STRING) return this.string(value.fields.value as string);
    if (LISTS.has(value.type)) {
      this.int(value.type.startsWith("java.util.HashMap/") ? value.items.length / 2 : value.items.length);
      value.items.forEach((item) => this.object(item));
    } else if (value.type === SINGLETON_LIST) {
      this.object(value.items[0]);
    } else if (value.type !== EMPTY_LIST) {
      for (const [name, kind] of TYPES[value.type]) {
        const field = value.fields[name] ?? null;
        if (kind === "o") this.object(field);
        else if (kind === "s") this.string(field as string | null);
        else if (kind === "l") this.long(Number(field));
        else this.int(Number(field));
      }
    }
    return this;
  }

  toRequest(): string {
    return ["7", "0", this.table.length, ...this.table.map(escape), ...this.values].join("|") + "|";
  }

  /** What Studie+ would have answered with. For tests. */
  toResponse(): string {
    const values = this.values.map((v) => (typeof v === "string" ? JSON.stringify(v) : v)).reverse();
    return `//OK[${[...values, JSON.stringify(this.table)].join(",")},0,7]`;
  }
}

/** The body of a call. `types` are the full names of the parameters' types ("I" is a number, "J" a long). */
export function buildRequest(
  base: string,
  strongName: string,
  service: string,
  method: string,
  types: string[],
  write: (w: GwtWriter) => void,
): string {
  const w = new GwtWriter();
  w.string(base).string(strongName).string(service).string(method).int(types.length);
  types.forEach((t) => w.string(t));
  write(w);
  return w.toRequest();
}
