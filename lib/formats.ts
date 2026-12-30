// What Studie+'s types look like, also after Studie+ has changed them.
//
// Every type is sent with a checksum that changes when its fields change, so a change can't go unnoticed. The new
// format is then read from Studie+'s own page (pageProgram.ts), which says what kind each field is, but not what it
// means. That is found by comparing it with the format in knownFormats.ts: the fields are sent in the alphabetical
// order of their names, so the ones that are still there are still in the same order.

import { KNOWN_FORMATS } from "./knownFormats.ts";

export interface Field {
  /** What this project calls it. Missing for fields nobody needs. */
  name?: string;
  /** o = object, s = string, i = whole number, d = decimal number, b = yes/no, l = long. */
  kind: string;
  /** The class of an object, if it is known. */
  type?: string;
}

export interface Format {
  /** In the order they are sent. */
  fields?: Field[];
  /** The names of the values, for an enum. It is sent as the number of one of them. */
  constants?: string[];
  /** For an enum: which number in knownFormats.ts each value has, -1 for a new one. */
  ordinals?: number[];
  /** Fields that are gone, or can't be told apart from new ones. They are left out of `fields`. */
  lost?: string[];
}

/** "dk.uddata.model.skema.Frava/3783712898" -> "dk.uddata.model.skema.Frava" */
export const withoutChecksum = (type: string): string => type.replace(/\/\d+$/, "");
/** "Frava" */
export const shortName = (type: string): string => withoutChecksum(type).split(".").pop()!;

// ───────────────────────── as text ─────────────────────────

/** "end:o.UDate s i" or, for an enum, "=OPEN,CLOSED". */
export function formatToText({ fields = [], constants }: Format): string {
  if (constants) return `=${constants.join(",")}`;
  return fields.map((f) => `${f.name ? `${f.name}:` : ""}${f.kind}${f.type ? `.${f.type}` : ""}`).join(" ");
}

export function textToFormat(text: string): Format {
  if (text.startsWith("=")) return { constants: text.slice(1).split(",") };
  return {
    fields: text.split(" ").filter(Boolean).map((part) => {
      const [, name, kind, type] = /^(?:(\w+):)?([a-z])(?:\.(.+))?$/.exec(part)!;
      return { name, kind, type };
    }),
  };
}

// ───────────────────────── from the old format to the new ─────────────────────────

/**
 * Gives the fields of `current` the names they have in `known`. A field only gets one if every way to explain the
 * change with as few added and removed fields as possible agrees about it.
 */
function nameFields(known: Field[], current: Field[]): Format {
  const [n, m] = [known.length, current.length];
  // If the page no longer says which classes there are, the kinds are all there is to go by.
  const typed = current.some((f) => f.type);
  const same = (a: Field, b: Field) => a.kind === b.kind && (!typed || a.type === b.type);
  const table = () => Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  // How many fields can be the same: before, and from, a place in both lists.
  const before = table();
  const from = table();
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      before[i][j] = Math.max(
        before[i - 1][j], before[i][j - 1], same(known[i - 1], current[j - 1]) ? before[i - 1][j - 1] + 1 : 0,
      );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      from[i][j] = Math.max(from[i + 1][j], from[i][j + 1], same(known[i], current[j]) ? from[i + 1][j + 1] + 1 : 0);

  const fields = current.map(({ kind, type }): Field => ({ kind, type }));
  const lost: string[] = [];
  known.forEach(({ name }, i) => {
    if (!name) return;
    const canBe = current.flatMap((field, j) =>
      same(known[i], field) && before[i][j] + 1 + from[i + 1][j + 1] === from[0][0] ? [j] : [],
    );
    const canBeGone = before[i].some((count, j) => count + from[i + 1][j] === from[0][0]);
    if (canBe.length === 1 && !canBeGone) fields[canBe[0]].name = name;
    else lost.push(name);
  });
  return { fields, lost };
}

/** Describes `current`, as read from the page, in the words of `known`. */
export function adapt(known: Format | undefined, current: Format): Format {
  if (current.constants) {
    const old = known?.constants;
    const named = !current.constants.includes("?");
    return {
      constants: current.constants,
      ordinals: old && current.constants.map((name, i) =>
        named ? old.indexOf(name) : old.length === current.constants!.length ? i : -1),
    };
  }
  return nameFields(known?.fields ?? [], current.fields ?? []);
}

// ───────────────────────── all formats ─────────────────────────

const known = new Map(Object.entries(KNOWN_FORMATS).map(([type, text]) => [type, textToFormat(text)]));
const knownByName = new Map([...known].map(([type, format]) => [withoutChecksum(type), format]));

/** Read from Studie+'s page since this version was made. */
const learned = new Map<string, Format>();

export const formatOf = (type: string): Format | undefined => known.get(type) ?? learned.get(type);

/** Adds a format that was read from the page. */
export function learn(type: string, current: Format): void {
  if (!known.has(type)) learned.set(type, adapt(knownByName.get(withoutChecksum(type)), current));
}

/**
 * Whether Studie+ has changed the type since this version was made. One that wasn't known before isn't a change:
 * Studie+ only sends the types an answer needs, and some are rare. A new field changes the type that holds it.
 */
export const hasChanged = (type: string): boolean => learned.has(type) && knownByName.has(withoutChecksum(type));

/** The full name, with its checksum, of a type in knownFormats.ts. */
export const knownType = (short: string): string | undefined => [...known.keys()].find((t) => shortName(t) === short);

/** Only for tests. */
export const forgetLearned = (): void => learned.clear();
