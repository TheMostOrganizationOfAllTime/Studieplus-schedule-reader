// Reads the formats out of the program behind a Studie+ page.
//
// The page can read every answer, so its program says which fields each type has and in what order. That program
// is public and always up to date. It is only searched as text, never run.
//
// GWT makes two functions for each type and registers them by the type's full name:
//   function Ezg(a,b){Hzg(b,cast(readObject(a),26));Izg(b,readString(a,a.b[--a.a])); ... superType(a,b)}
//   a[ouj]=[Fzg,Ezg,Gzg]        create, read the fields, write the fields. ouj='dk.uddata...SkemaBegivenhed/531356383'
// The names are different in every version, so the functions are recognised by what they do.

import type { Format } from "./formats.ts";

const NAME = String.raw`[\w$]+`;
/** Takes the next value of the answer:  a.b[--a.a] */
const next = (reader: string) => String.raw`${reader}\.${NAME}\[--${reader}\.${NAME}\]`;
const NEXT = next(NAME);
const quoted = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The program is sent as a list of texts that contain the code. */
function unpack(file: string): string {
  const start = file.indexOf("([");
  if (!/^[\w$.\s]+$/.test(file.slice(0, start))) return file;
  const text = /\s*,?\s*(?:"((?:[^"\\]|\\[^])*)"|'((?:[^'\\]|\\[^])*)')/y;
  const parts: string[] = [];
  text.lastIndex = start + 2;
  for (let m = text.exec(file); m; m = text.exec(file)) parts.push(m[1] ?? m[2]);
  return parts
    .join("")
    .replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[^])/g, (_, e: string) =>
      e.length > 1 ? String.fromCharCode(parseInt(e.slice(1), 16)) : ({ n: "\n", t: "\t", r: "\r" }[e] ?? e),
    );
}

/** The functions that matter in the program. */
interface Functions {
  /** Type -> the functions that create it and read its fields. */
  types: Map<string, [create: string, read: string]>;
  readObject: string;
  readString: string;
  /** Functions that read one value, with the kind they read. */
  readers: Map<string, string>;
}

function findFunctions(code: string): Functions {
  const constants = new Map<string, string>();
  for (const m of code.matchAll(/([\w$]+)='((?:\[+L)?[\w$]+(?:\.[\w$]+)+;?\/\d+)'/g)) constants.set(m[1], m[2]);
  const types: Functions["types"] = new Map();
  const entries = /\[(?:([\w$]+)|'([^']+\/\d+)')\]=\[([\w$]*),([\w$]*)(?:,[\w$]*)?\]/g;
  for (const m of code.matchAll(entries)) {
    const type = m[2] ?? constants.get(m[1]);
    // Types that are only sent, never received, have no functions for reading.
    if (type && m[3] && m[3] !== "undefined" && m[4] && m[4] !== "undefined") types.set(type, [m[3], m[4]]);
  }

  const find = (pattern: string) => new RegExp(`function (${NAME})${pattern}`).exec(code)?.[1];
  const readObject = find(String.raw`\((\w)\)\{var [\w,]+;(\w)=${next("\\2")};if\(\3<0\)`);
  const readString = find(String.raw`\((\w),(\w)\)\{return \3>0\?\2\.${NAME}\[\3-1\]:null\}`);
  if (!readObject || !readString || types.size === 0)
    throw new Error("the formats can't be found in the program of the page");
  const readers: Functions["readers"] = new Map();
  const single = {
    b: String.raw`\((\w)\)\{return !!${next("\\2")}\}`,
    d: String.raw`\((\w)\)\{return Number\(${next("\\2")}\)\}`,
    l: String.raw`\((\w)\)\{var (\w)=${next("\\2")};return ${NAME}\(\3\)\}`,
  };
  // There can be more than one that do the same.
  for (const [kind, pattern] of Object.entries(single))
    for (const m of code.matchAll(new RegExp(`function (${NAME})${pattern}`, "g"))) readers.set(m[1], kind);
  return { types, readObject, readString, readers };
}

export class PageProgram {
  readonly permutation: string;
  private readonly code: string;
  private found: Functions | null = null;
  private classes: Map<string, string> | null = null;

  /** `file` is what <permutation>.cache.js holds. */
  constructor(file: string, permutation = "") {
    this.permutation = permutation;
    this.code = unpack(file);
  }

  /** Throws if the program is built in another way than expected. */
  private get functions(): Functions {
    return (this.found ??= findFunctions(this.code));
  }

  /** All types the page can read, with their checksums. */
  get typeNames(): string[] {
    return [...this.functions.types.keys()];
  }

  /** The type with this name, whatever its checksum is now. */
  current(name: string): string | undefined {
    return this.typeNames.find((t) => t.startsWith(`${name}/`));
  }

  /** The format of a type, or null if the program doesn't have it or describes it in an unknown way. */
  format(type: string): Format | null {
    const functions = this.functions.types.get(type);
    if (!functions) return null;
    const constants = this.enumConstants(functions[0]);
    if (constants) return { constants };
    const created = this.fieldsIn(functions[0]);
    const read = this.fieldsIn(functions[1]);
    return created && read ? { fields: [...created, ...read] } : null;
  }

  has(text: string): boolean {
    return this.code.includes(text);
  }

  /** The checksum of a service, which has to be sent with every call. */
  strongName(service: string): string | undefined {
    return new RegExp(String.raw`(?<![\w$])${quoted(service)}[\\'",\s]+([0-9A-F]{32})`).exec(this.code)?.[1];
  }

  // ───────────────────────── reading the code ─────────────────────────

  private functionAt(name: string): { parameters: string; body: string } | null {
    const start = this.code.indexOf(`function ${name}(`);
    if (start === -1) return null;
    const open = this.code.indexOf("{", start);
    const token = /'(?:[^'\\]|\\[^])*'|"(?:[^"\\]|\\[^])*"|[{}]/g;
    token.lastIndex = open;
    let depth = 0;
    for (let m = token.exec(this.code); m; m = token.exec(this.code)) {
      if (m[0] === "{") depth++;
      else if (m[0] === "}" && --depth === 0) {
        return {
          parameters: this.code.slice(this.code.indexOf("(", start) + 1, this.code.indexOf(")", start)),
          body: this.code.slice(open + 1, m.index),
        };
      }
    }
    return null;
  }

  /** The kinds of the fields a function reads, in order. Null if it does something unexpected. */
  private fieldsIn(name: string, depth = 0): Format["fields"] | null {
    const found = this.functionAt(name);
    if (!found || depth > 10) return null;
    const { parameters, body } = found;
    const { readObject, readString, readers } = this.functions;
    if (/\b(?:for|while)\(/.test(body) && new RegExp(NEXT).test(body)) return null;
    const reader = parameters.split(",")[0];
    const fields: NonNullable<Format["fields"]> = [];
    const step = new RegExp(String.raw`(?<![\w$.])(${NAME})\(([\w,]*)(\))?|${NEXT}`, "g");
    for (let m = step.exec(body); m; m = step.exec(body)) {
      const [whole, callee, args, closed] = m;
      if (!callee) fields.push({ kind: "i" });
      else if (callee === readString && args.startsWith(`${reader},`)) {
        fields.push({ kind: "s" });
        const value = new RegExp(NEXT, "y");
        value.lastIndex = m.index + callee.length + 1 + reader.length + 1;
        if (!value.test(body)) return null;
        step.lastIndex = value.lastIndex;
      } else if (!closed) {
        // A setter or a cast around the value. What is inside of it is looked at next.
        step.lastIndex = m.index + callee.length + 1;
      } else if (callee === readObject) {
        const cast = /^,(\d+)\)/.exec(body.slice(m.index + whole.length));
        fields.push({ kind: "o", type: cast ? this.className(cast[1]) : undefined });
      } else if (args === reader && readers.has(callee)) {
        fields.push({ kind: readers.get(callee)! });
      } else if (args === parameters && parameters.includes(",")) {
        // The fields of the type it extends.
        const more = this.fieldsIn(callee, depth + 1);
        if (!more) return null;
        fields.push(...more);
      } else if (args.split(",").includes(reader)) return null;
    }
    return fields;
  }

  /** The class that has this number in the program: a cast only says the number. */
  private className(id: string): string | undefined {
    if (!this.classes) {
      this.classes = new Map();
      const made = new RegExp(String.raw`=${NAME}\(${NAME},'([\w$/]+)',(\d+)[,)]`, "g");
      for (const m of this.code.matchAll(made)) if (!this.classes.has(m[2])) this.classes.set(m[2], m[1].replace(/\//g, "$"));
    }
    return this.classes.get(id);
  }

  /**
   * What follows `<name>=` where it matches the pattern. A plain search for the name comes first, because a phone
   * needs a tenth of a second to search the whole program with a pattern.
   */
  private assigned(name: string, pattern: RegExp): RegExpExecArray | null {
    const start = `${name}=`;
    for (let at = this.code.indexOf(start); at !== -1; at = this.code.indexOf(start, at + 1)) {
      if (at > 0 && /[\w$]/.test(this.code[at - 1])) continue;
      const after = new RegExp(pattern, "y");
      after.lastIndex = at + start.length;
      const found = after.exec(this.code);
      if (found) return found;
    }
    return null;
  }

  /** The names of an enum's values, in order. Null if the function doesn't create an enum. */
  private enumConstants(create: string): string[] | null {
    let body = this.functionAt(create)?.body ?? "";
    if (!new RegExp(String.raw`=${NEXT};.*return ${NAME}\[${NAME}\]$`, "s").test(body)) return null;
    const list = () => /\[([\w$]+(?:,[\w$]+)*)\]\)/.exec(body)?.[1].split(",");
    let values = list();
    if (!values) {
      // The list is made by a function of its own.
      const other = /=([\w$]+)\(\);return/.exec(body)?.[1];
      body = (other && this.functionAt(other)?.body) || "";
      values = list();
    }
    return (
      values?.map((value) => {
        const made = this.assigned(value, new RegExp(String.raw`new ${NAME}\((?:'([^']*)'|(${NAME}))`));
        const text = made?.[1] ?? (made?.[2] && this.assigned(made[2], /'([^']*)'/)?.[1]);
        return text || "?";
      }) ?? null
    );
  }
}
