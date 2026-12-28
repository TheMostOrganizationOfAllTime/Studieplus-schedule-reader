#!/usr/bin/env -S npx tsx
// Compares what this project knows about Studie+'s formats with what Studie+'s own pages say. Needs no login.
//
//   npm run formats               says what changed. Exit code 2 if something did.
//   npm run formats -- --update   also puts it in lib/knownFormats.ts, with the names of the fields that are still there.
//
// formats.yml runs it every day and opens an issue when something changed.

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { adapt, formatToText, shortName, textToFormat, withoutChecksum, type Format } from "../lib/formats.ts";
import { KNOWN_FORMATS } from "../lib/knownFormats.ts";
import type { PageProgram } from "../lib/pageProgram.ts";
import { loadPage, OPGAVE, SKEMA, type Program } from "../lib/program.ts";

/** What this project calls. */
const PAGES: { name: string; program: Program<string>; methods: string[] }[] = [
  // First, because the schedule's page also knows the types of assignments, but not all about them.
  {
    name: "assignments",
    program: OPGAVE,
    methods: [
      "getAlleAfleveringer", "getAflevering", "getPersGruppeStatus", "opretGruppe", "forladGruppe", "accepterInvitation",
      "getFrieElever", "opdaterInvitationer", "findRessourcerPerContainer", "hentRessourceUrlText", "hentRessourceUrl",
      "retRessourceNavn", "sletRessource", "opretRessource", "opretRessourceUpload", "hentRessourceUploadFortsat",
      "afslutRessourceUpload",
    ],
  },
  {
    name: "schedule",
    program: SKEMA,
    methods: ["hentEgnePersSkemaData", "hentLokaSkemaData", "hentMedaSkemaData", "isGymnasieelev", "sletIndsetEgenFrava"],
  },
];
/** Types that are sent in a call. The app only learns how to read new ones. */
const SENT = ["UDate", "Gruppe", "Frava", "Frava$Status", "Ressource$Type", "RessourceObjektType", "RessourceKey"];

const { values: options } = parseArgs({
  options: { update: { type: "boolean", default: false }, report: { type: "string" } },
});

/** What the app can't solve by itself, and what it can. */
const work: string[] = [];
const fine: string[] = [];
const updated: Record<string, string> = {};

/** Studie+ sometimes closes the connection halfway. That isn't a change, so it is tried a few times. */
async function patiently<T>(download: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await download();
    } catch (e) {
      if (i === tries) throw e;
      await new Promise((resolve) => setTimeout(resolve, i * 5_000));
    }
  }
}

/** The parts of a program that the page only loads when it needs them. They are numbered from 1. */
async function laterParts({ base }: Program<string>, permutation: string): Promise<string[]> {
  const parts: string[] = [];
  while (parts.length < 50) {
    const response = await fetch(`${base}deferredjs/${permutation}/${parts.length + 1}.cache.js`);
    if (!response.ok) break;
    parts.push(await response.text());
  }
  return parts;
}

const pages: PageProgram[] = [];
for (const { name, program, methods } of PAGES) {
  const page = await patiently(() => loadPage(null, program));
  if (!page) {
    work.push(`The program of the ${name} page isn't at ${program.base}${program.script} anymore.`);
    continue;
  }
  pages.push(page);
  const parts = await patiently(() => laterParts(program, page.permutation));
  for (const method of methods)
    if (!page.has(`'${method}'`) && !parts.some((part) => part.includes(method))) work.push(`The ${name} page no longer calls \`${method}\`.`);
  for (const service of Object.keys(program.services))
    if (!page.strongName(service)) work.push(`The version of \`${service}\` can't be found in the ${name} page.`);
}

const lookUp = (name: string): [type: string, format: Format | null] | null => {
  for (const page of pages) {
    const type = page.current(name);
    if (type) return [type, page.format(type)];
  }
  return null;
};

try {
  for (const [type, text] of Object.entries(KNOWN_FORMATS)) {
    const known = textToFormat(text);
    const needed = !!known.constants || !!known.fields?.some((f) => f.name);
    const found = lookUp(withoutChecksum(type));
    if (!found) {
      // The page can stop using a type that this project doesn't need either.
      if (needed) work.push(`\`${type}\` is gone.`);
      updated[type] = text;
      continue;
    }
    const [current, format] = found;
    if (!format) {
      work.push(`\`${current}\` is described in a way that can't be read.`);
      updated[type] = text;
      continue;
    }
    const adapted = adapt(known, format);
    updated[current] = formatToText(adapted);
    if (current === type && updated[current] === text) continue;

    const lost = known.constants ? known.constants.filter((c) => !format.constants?.includes(c)) : adapted.lost!;
    const change = `\`${type}\` is now \`${current}\``;
    if (lost.length > 0) work.push(`${change}. Lost: ${lost.map((name) => `\`${name}\``).join(", ")}`);
    else if (SENT.includes(shortName(type))) work.push(`${change}. The app sends this type, and can't do that until it is updated.`);
    else fine.push(`${change}.`);
  }
} catch (e) {
  work.push(`The pages are built in another way than before: ${(e as Error).message}.`);
}

const list = (title: string, lines: string[]) => (lines.length ? [`### ${title}`, "", ...lines.map((l) => `- ${l}`), ""] : []);
if (work.length + fine.length === 0) {
  console.log(`All ${Object.keys(KNOWN_FORMATS).length} formats are as expected.`);
} else {
  const title = work.length > 0 ? "Studie+ changed its format, and the app needs an update" : "Studie+ changed its format, and the app adapts to it";
  const body = [
    "Found by comparing `lib/knownFormats.ts` with the program behind Studie+'s own pages.", "",
    ...list("Needs an update", work),
    ...list("The app handles these by itself", fine),
    "To update the project, run `npm run formats -- --update`, give fields that lost their name the right one in " +
      "`lib/knownFormats.ts`, and run the tests.",
  ].join("\n");
  const id = createHash("sha256").update([...work, ...fine].join("\n")).digest("hex").slice(0, 16);
  console.log(`${title}\n\n${body}`);
  if (options.report) writeFileSync(options.report, JSON.stringify({ title, body: `${body}\n\n<!-- formats ${id} -->`, id }));
  if (options.update) {
    const lines = Object.entries(updated)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([type, text]) => `  ${JSON.stringify(type)}:\n    ${JSON.stringify(text)},\n`);
    writeFileSync(
      new URL("../lib/knownFormats.ts", import.meta.url),
      `// The fields of Studie+'s types in the order they are sent, as "name:kind.Class", see formats.ts. The names are ours,
// and only given to the fields that are used. Made with: npm run formats -- --update

export const KNOWN_FORMATS: Record<string, string> = {\n${lines.join("")}};\n`,
    );
    console.log("\nlib/knownFormats.ts is updated.");
  }
  process.exitCode = 2;
}
