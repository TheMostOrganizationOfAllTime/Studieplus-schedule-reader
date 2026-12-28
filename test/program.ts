// A stand-in for the program behind a Studie+ page, built the way GWT builds them, for testing changes of the format.

import { formatToText, shortName, textToFormat, type Format } from "../lib/formats.ts";
import { KNOWN_FORMATS } from "../lib/knownFormats.ts";

/** The checksum a type gets in these tests when it is changed. */
export const CHANGED = "1234567890";
const nameOf = (type: string) => type.replace(/\/\d+$/, "");

/** The formats of the page: the known ones, where `changes` has new ones for some, by short name. */
export function pageFormats(changes: Record<string, string>): Record<string, Format> {
  return Object.fromEntries(
    Object.entries(KNOWN_FORMATS).map(([type, text]) => {
      const change = changes[shortName(type)];
      return change === undefined ? [type, textToFormat(text)] : [`${nameOf(type)}/${CHANGED}`, textToFormat(change)];
    }),
  );
}

const READ: Record<string, string> = {
  s: "rs(a,a.b[--a.a])", i: "a.b[--a.a]", b: "rb(a)", d: "rd(a)", l: "rl(a)",
};

/** What <permutation>.cache.js would hold. */
export function pageProgram(formats: Record<string, Format>, strongNames: Record<string, string> = {}): string {
  const classes = [...new Set(Object.values(formats).flatMap((f) => f.fields ?? []).flatMap((f) => f.type ?? []))];
  const lines = [
    "function ro(a){var b,c,d,e;b=a.b[--a.a];if(b<0){return zo(a.e,-(b+1))}c=rs(a,b);return c}",
    "function rs(b,a){return a>0?b.d[a-1]:null}",
    "function rb(a){return !!a.b[--a.a]}",
    "function rd(a){return Number(a.b[--a.a])}",
    "function rl(b){var a=b.b[--b.a];return lo(a)}",
    ...classes.map((name, i) => `H1c(${i + 1},8,{},x);var k${i}=_Yh(pk,'${name.replace("$", "/")}',${i + 1});`),
    ...Object.entries(strongNames).map(([service, name]) => `function s(){B.call(this,k(),'${service}','${name}',P)}`),
  ];
  Object.entries(formats).forEach(([type, { fields = [], constants }], i) => {
    if (constants) {
      lines.push(
        ...constants.map((name, j) => `c${i}_${j}=new En('${name}',${j});`),
        `function n${i}(a){var b,c;b=a.b[--a.a];c=(ci(),sU(mU(X,1),T,4,0,[${constants.map((_, j) => `c${i}_${j}`)}]));return c[b]}`,
        `function r${i}(a,b){}`,
      );
    } else {
      // The second half is read by the type it extends, like Studie+'s kinds of users.
      const statements = fields.map(({ kind, type: name }, j) =>
        kind === "o"
          ? `x${j}(b,ca(ro(a),${name ? classes.indexOf(name) + 1 : 9999}))`
          : j % 2 ? `x${j}(b,${READ[kind]})` : `b.f${j}=${READ[kind]}`,
      );
      const half = Math.ceil(statements.length / 2);
      lines.push(
        `function n${i}(a){return new T${i}}`,
        `function r${i}(a,b){${[...statements.slice(0, half), `q${i}(a,b)`].join(";")}}`,
        `function q${i}(a,b){${statements.slice(half).join(";")}}`,
      );
    }
    lines.push(`t${i}='${type}';a[t${i}]=[n${i},r${i},w${i}];`);
  });
  // Sent as a list of texts, some with ' and some with " around them.
  const code = lines.join("\n");
  const middle = code.indexOf("\n", code.length / 2);
  const second = code.slice(middle).replace(/[\\']/g, "\\$&").replace(/\n/g, "\\n");
  return `skema.onScriptDownloaded([${JSON.stringify(code.slice(0, middle))},'${second}']);\n`;
}

export { formatToText };
