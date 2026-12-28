// Reads and writes GWT-RPC, the format every Studie+ service speaks.
//
// A response looks like  //OK[ ...values..., ["string table"...], 0, 7 ]  and is read from the back. A value
// says what type it has by pointing into the string table ("java.lang.Integer/3438268394"), and then follow
// that type's fields in a fixed order. decoder.ts gets by with looking for patterns, but objects that have
// to be sent back must be read completely. formats.ts knows which fields each type has.

import { formatOf, knownType, shortName, withoutChecksum } from "./formats.ts";
import { FormatError } from "./types.ts";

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

  /** Without the package and the checksum: "SkemaBegivenhed". */
  get name(): string {
    return shortName(this.type);
  }

  /** Stops if one of the fields disappeared when Studie+ changed the type. Only for what can't be done without. */
  need(...names: string[]): this {
    const gone = names.filter((name) => !(name in this.fields));
    if (gone.length > 0) throw new FormatError(`${this.type} no longer has: ${gone.join(", ")}`);
    return this;
  }
}

export type GwtValue = GwtObject | string | number | boolean | null;

/** Java's own types, by name. They hold one value, and their checksums belong to Java and not to Studie+. */
const VALUES: Record<string, { type: string; fields: [name: string, kind: string][] }> = {
  "java.lang.Integer": { type: "java.lang.Integer/3438268394", fields: [["value", "i"]] },
  "java.lang.Short": { type: "java.lang.Short/551743396", fields: [["value", "i"]] },
  "java.lang.Long": { type: "java.lang.Long/4227064769", fields: [["value", "l"]] },
  "java.lang.Double": { type: "java.lang.Double/858496421", fields: [["value", "d"]] },
  "java.lang.Boolean": { type: "java.lang.Boolean/476441737", fields: [["value", "b"]] },
  "java.lang.String": { type: "java.lang.String/2004016611", fields: [["value", "s"]] },
  "java.util.Date": { type: "java.util.Date/3385151746", fields: [["time", "l"]] },
  "java.sql.Date": { type: "java.sql.Date/730999118", fields: [["time", "l"]] },
  "java.sql.Timestamp": { type: "java.sql.Timestamp/3040052672", fields: [["time", "l"], ["nanos", "i"]] },
};

/** Types that hold a list. The items follow after how many there are. */
const LISTS = new Set([
  "java.util.ArrayList", "java.util.Arrays$ArrayList", "java.util.LinkedList", "java.util.Vector", "java.util.Stack",
  "java.util.HashSet", "java.util.LinkedHashSet", "java.util.TreeSet",
]);
/** The items of these are key, value, key, value... */
const MAPS = new Set(["java.util.HashMap", "java.util.LinkedHashMap", "java.util.TreeMap"]);
/** What sorts these is sent before the items. */
const SORTED = new Set(["java.util.TreeSet", "java.util.TreeMap"]);
/** Whether the order changes when something is looked up is sent before the items. */
const LINKED_MAP = "java.util.LinkedHashMap";
const STRINGS = "[Ljava.lang.String;";
const EMPTY = new Set(["java.util.Collections$EmptyList", "java.util.Collections$EmptySet", "java.util.Collections$EmptyMap"]);
const SINGLETON = "java.util.Collections$SingletonList";
const COLLECTIONS: Record<string, string> = {
  ArrayList: "java.util.ArrayList/4159755760",
  HashMap: "java.util.HashMap/1797211028",
};

/** How to read or write everything that isn't a list. Undefined if the type is unknown. */
function fieldsOf(type: string): [name: string, kind: string][] | undefined {
  const value = VALUES[withoutChecksum(type)];
  if (value) return value.fields;
  const format = formatOf(type);
  if (format?.constants) return [["ordinal", "i"]];
  return format?.fields?.map(({ name, kind }, i) => [name ?? `#${i}`, kind]);
}

const isKnown = (type: string): boolean => {
  const name = withoutChecksum(type);
  return LISTS.has(name) || MAPS.has(name) || EMPTY.has(name) || name === SINGLETON || name.startsWith("[L") ||
    fieldsOf(type) !== undefined;
};

/** The full name, with its checksum, of a type this project knows. */
export function typeName(short: string): string {
  const found = COLLECTIONS[short] ?? VALUES[`java.lang.${short}`]?.type ?? knownType(short);
  if (!found) throw new Error(`Unknown type ${short}`);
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

const TYPE = /^(?:\[+L)?[\w$]+(?:\.[\w$]+)+;?\/\d+$/;

export class GwtReader {
  private readonly values: string[] = [];
  private readonly table: string[] = [];
  /** Every object that was read, in order. */
  readonly seen: GwtObject[] = [];

  /** `text` is everything after //OK or //EX. */
  constructor(text: string) {
    let depth = 0;
    for (const [token] of text.matchAll(TOKENS)) {
      if (token === "[") depth++;
      else if (token === "]") depth--;
      else if (depth === 2) this.table.push(unescape(token));
      else this.values.push(token.startsWith('"') ? unescape(token) : token);
    }
    if (this.values.length < 2) throw new FormatError("The answer from Studie+ is incomplete.");
    this.values.length -= 2; // flags and version
  }

  private next(): string {
    const value = this.values.pop();
    if (value === undefined) throw new FormatError("The answer from Studie+ ended too early.");
    return value;
  }

  private number(): number {
    const value = Number(this.next());
    if (Number.isNaN(value)) throw new FormatError("The answer from Studie+ has a text where a number should be.");
    return value;
  }

  string(): string | null {
    const ref = this.number();
    if (ref === 0) return null;
    const text = this.table[ref - 1];
    if (text === undefined) throw new FormatError("The answer from Studie+ refers to a text that isn't in it.");
    return text;
  }

  private yesNo(): boolean {
    const value = this.number();
    if (value !== 0 && value !== 1) throw new FormatError("The answer from Studie+ has a number where a yes or no should be.");
    return value === 1;
  }

  private field(kind: string): GwtValue {
    switch (kind) {
      case "o": return this.object();
      case "s": return this.string();
      case "b": return this.yesNo();
      case "d": return Number(this.next());
      case "l": return textToLong(this.next());
      default: return this.number();
    }
  }

  object(): GwtObject | null {
    const ref = this.number();
    if (ref < 0) {
      // The same object as earlier in the answer.
      const earlier = this.seen[-ref - 1];
      if (!earlier) throw new FormatError("The answer from Studie+ refers to something that isn't in it.");
      return earlier;
    }
    if (ref === 0) return null;
    const type = this.table[ref - 1];
    if (!type || !TYPE.test(type)) throw new FormatError("The answer from Studie+ has an object without a type.");

    const object = new GwtObject(type);
    this.seen.push(object); // before its fields, because those can hold objects too
    const name = withoutChecksum(type);
    if (LISTS.has(name) || MAPS.has(name) || name.startsWith("[L")) {
      if (SORTED.has(name)) object.fields.order = this.object();
      if (name === LINKED_MAP) object.fields.order = this.yesNo();
      const count = this.number() * (MAPS.has(name) ? 2 : 1);
      for (let i = 0; i < count; i++) object.items.push(name === STRINGS ? this.string() : this.object());
    } else if (name === SINGLETON) {
      object.items.push(this.object());
    } else if (!EMPTY.has(name)) {
      const fields = fieldsOf(type);
      if (!fields) throw new FormatError(`Studie+ sent something unknown: ${type}`);
      for (const [field, kind] of fields) object.fields[field] = this.field(kind);
      const ordinals = formatOf(type)?.ordinals;
      if (ordinals) {
        object.fields.sent = object.fields.ordinal;
        object.fields.ordinal = ordinals[object.fields.ordinal as number] ?? -1;
      }
    }
    return object;
  }

  /** Checks that everything was read. Only then it is certain that every value was taken for what it is. */
  end(): void {
    if (this.values.length > 0)
      throw new FormatError(`${this.values.length} values of the answer from Studie+ were left over.`);
  }

  /** All types in the answer. */
  get types(): string[] {
    return this.table.filter((s) => TYPE.test(s));
  }

  /** The ones that can't be read. What a teacher wrote could look like a type, so they may not all be real. */
  get unknownTypes(): string[] {
    return this.types.filter((type) => /^(?:\[+L)?(?:dk|java|com|org)\./.test(type) && !isKnown(type));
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

    const name = withoutChecksum(value.type);
    if (LISTS.has(name) || MAPS.has(name) || name.startsWith("[L")) {
      if (SORTED.has(name)) this.object(value.fields.order ?? null);
      if (name === LINKED_MAP) this.int(Number(value.fields.order ?? 0));
      this.int(MAPS.has(name) ? value.items.length / 2 : value.items.length);
      value.items.forEach((item) => (name === STRINGS ? this.string(item as string | null) : this.object(item)));
    } else if (name === SINGLETON) {
      this.object(value.items[0]);
    } else if (!EMPTY.has(name)) {
      if (value.fields.sent !== undefined) return this.int(value.fields.sent as number);
      for (const [fieldName, kind] of fieldsOf(value.type)!) {
        const field = value.fields[fieldName] ?? null;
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
