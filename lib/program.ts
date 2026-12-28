// Calls the services behind Studie+'s pages. Each page is a program of its own, with its own services and version.
//
// When Studie+ gets a new version, everything that is needed to keep up is read from the page's program: what the
// version is called, and what the types that changed look like now. What was found is stored, so it is only read once.

import { HOST, post, timeoutSignal } from "./http.ts";
import { formatToText, learn, textToFormat } from "./formats.ts";
import { buildRequest, GwtReader, type GwtWriter } from "./gwt.ts";
import { PageProgram } from "./pageProgram.ts";
import { ScheduleError, type Config } from "./types.ts";

/** What Studie+ checks to see that a call comes from its current version. See findVersion. */
export interface Version<Service extends string = string> {
  permutation: string;
  strongNames: Record<Service, string>;
}

export interface Program<Service extends string> {
  /** The module's own address, where its script is. */
  base: string;
  /** What the names of the services are added to. */
  serviceBase: string;
  script: string;
  /** The full name of each service. */
  services: Record<Service, string>;
  /** The last one that was seen. */
  version: Version<Service>;
}

export const SKEMA_BASE = `${HOST}/skema/skema/`;
/** The schedule. */
export const SKEMA: Program<"skemaservice" | "fravaservice"> = {
  base: SKEMA_BASE,
  serviceBase: SKEMA_BASE,
  script: "skema.nocache.js",
  services: {
    skemaservice: "dk.uddata.services.interfaces.SkemaService",
    fravaservice: "dk.uddata.gwt.skema.shared.service.FravaService",
  },
  version: {
    permutation: "F8D5F1C0E171C7912A6467DF169D4A37",
    strongNames: {
      skemaservice: "C866CFA55BE479B0FF46F6EEC155CF08",
      fravaservice: "6405B87318F2E0EFD35758CDA36C96C2",
    },
  },
};

/** The assignments. */
export const OPGAVE: Program<"opgaveservice" | "ressourceservice"> = {
  base: `${HOST}/opgave/opgave/`,
  // Unlike the schedule's, these services aren't below the module's own address.
  serviceBase: `${HOST}/opgave/`,
  script: "opgave.nocache.js",
  services: {
    opgaveservice: "dk.uddata.services.interfaces.OpgaveService",
    ressourceservice: "dk.uddata.services.interfaces.RessourceService",
  },
  version: {
    permutation: "88F967703C830CD414D9604908399A64",
    strongNames: {
      opgaveservice: "CDC73E80BB28ACADA6031BDF0859DF03",
      ressourceservice: "7BDAD68D62AEDE8123742853F43E426C",
    },
  },
};

/** Studie+ understood the call but refused it. The message is Studie+'s own, or empty. */
export class RefusedError extends Error {}

type Arguments<Service extends string> = [
  cfg: Config, service: Service, method: string, types: string[], write?: (w: GwtWriter) => void,
];
export type Call<Service extends string> = (...args: Arguments<Service>) => Promise<GwtReader>;
export type Ask<Service extends string> = (...args: Arguments<Service>) => Promise<string>;

// ───────────────────────── what has been learned ─────────────────────────

/** Where the app or the server keeps what was read from the pages. */
export interface Store {
  load: () => Promise<string | null>;
  save: (text: string) => void;
}
let store: Store | null = null;
let restored: Promise<void> | null = null;
let learned = { versions: {} as Record<string, Version>, formats: {} as Record<string, string> };

export function setProgramStore(newStore: Store): void {
  store = newStore;
  restored = null;
}

const restore = (): Promise<void> =>
  (restored ??= (async () => {
    try {
      const { versions = {}, formats = {} } = JSON.parse((await store?.load()) ?? "{}");
      for (const [type, text] of Object.entries(formats)) learn(type, textToFormat(text as string));
      learned = { versions, formats };
    } catch {
      // It is only read from the page again.
    }
  })());

const save = () => store?.save(JSON.stringify(learned));

// ───────────────────────── calling ─────────────────────────

/** Gives the functions that call the services of a program. `ask` gives the whole answer, `call` reads it. */
export function connect<Service extends string>(
  program: Program<Service>,
  /** The version that was seen while logging in, if there is one. */
  seenAtLogin: (cfg: Config, service: Service) => Version<Service> | null = () => null,
): { ask: Ask<Service>; call: Call<Service> } {
  const { base, serviceBase, services } = program;
  const current = () => (learned.versions[base] as Version<Service> | undefined) ?? program.version;

  // Shared by all calls that are running, because the file is a few megabytes.
  let running = 0;
  let loading: Promise<PageProgram | null> | null = null;
  const page = (cfg: Config, permutation?: string) => (loading ??= loadPage(cfg, program, permutation));
  /** Types that aren't in the page's program either. */
  const nowhere = new Set<string>();

  const ask: Ask<Service> = async (cfg, service, method, types, write = () => {}) => {
    await restore();
    const send = async (version: Version<Service>): Promise<{ text: string } | { outdated: unknown }> => {
      try {
        const body = buildRequest(base, version.strongNames[service], services[service], method, types, write);
        const text = await post(cfg, body, { url: serviceBase + service, base, permutation: version.permutation });
        return text.includes("IncompatibleRemoteServiceException")
          ? { outdated: new ScheduleError("HTTP 500: Studie+ has a new version that couldn't be found") }
          : { text };
      } catch (e) {
        if (e instanceof Error && e.message.startsWith("HTTP 500")) return { outdated: e };
        throw e;
      }
    };

    const tried = current();
    let answer = await send(tried);
    // Then the call wasn't carried out, probably because Studie+ has a new version.
    if ("outdated" in answer) {
      const { outdated } = answer;
      const found = await findVersion(cfg, program, tried, (permutation) => page(cfg, permutation)).catch(() => null);
      for (const version of [found, seenAtLogin(cfg, service)]) {
        if (!version || JSON.stringify(version) === JSON.stringify(tried)) continue;
        answer = await send(version);
        if ("outdated" in answer) continue;
        learned.versions[base] = version;
        save();
        break;
      }
      if ("outdated" in answer) throw outdated;
    }

    if (answer.text.startsWith("//OK")) await learnTypes(cfg, answer.text);
    return answer.text;
  };

  /** Finds out what the types in the answer look like, if some of them changed. */
  async function learnTypes(cfg: Config, text: string): Promise<void> {
    const unknown = new GwtReader(text.slice(4)).unknownTypes.filter((type) => !nowhere.has(type));
    if (unknown.length === 0) return;
    try {
      const program = await page(cfg);
      if (!program) return;
      let changed = false;
      for (const type of unknown) {
        const format = program.format(type);
        if (!format) nowhere.add(type);
        else {
          learn(type, format);
          learned.formats[type] = formatToText(format);
          changed = true;
        }
      }
      if (changed) save();
    } catch (e) {
      // Whoever reads the answer finds out that it doesn't know the type.
      console.warn(`Could not read the new format from ${base}: ${(e as Error).message}`);
    }
  }

  const counted: Ask<Service> = async (...args) => {
    running++;
    try {
      return await ask(...args);
    } finally {
      if (--running === 0) loading = null;
    }
  };

  return {
    ask: counted,
    call: async (...args) => {
      const text = await counted(...args);
      if (text.startsWith("//EX")) throw new RefusedError(new GwtReader(text.slice(4)).messages().join(" "));
      if (!text.startsWith("//OK"))
        throw new ScheduleError(`Studie+ did not answer the request:\n  ${text.slice(0, 300)}`);
      return new GwtReader(text.slice(4));
    },
  };
}

// ───────────────────────── the page's program ─────────────────────────

async function getFile(cfg: Config | null, url: string): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: cfg ? { Cookie: `instnr=${cfg.instnr}; utoken=${cfg.utoken}` } : {},
      credentials: "omit",
      signal: timeoutSignal(30_000),
    });
    return response.ok ? await response.text() : "";
  } catch (e) {
    throw new ScheduleError(`Could not reach Studie+: ${(e as Error).message}`);
  }
}

/** The names of the page's current program. There is one for each kind of browser, and they all do the same. */
async function permutations(cfg: Config | null, { base, script }: Program<string>): Promise<string[]> {
  return [...(await getFile(cfg, base + script)).matchAll(/'([0-9A-F]{32})'/g)].map((m) => m[1]);
}

/** Null if it isn't where it used to be. The program is public, so it can also be read without a login. */
export async function loadPage(
  cfg: Config | null,
  program: Program<string>,
  permutation?: string,
): Promise<PageProgram | null> {
  permutation ??= (await permutations(cfg, program))[0];
  const file = permutation && (await getFile(cfg, `${program.base}${permutation}.cache.js`));
  return file ? new PageProgram(file, permutation) : null;
}

/** Reads from the page's own program what the current version is. Null if nothing changed. */
async function findVersion<Service extends string>(
  cfg: Config,
  program: Program<Service>,
  known: Version<Service>,
  page: (permutation: string) => Promise<PageProgram | null>,
): Promise<Version<Service> | null> {
  const current = await permutations(cfg, program);
  if (current.length === 0 || current.includes(known.permutation)) return null;
  const found = await page(current[0]);
  if (!found) return null;
  const strongNames = { ...known.strongNames };
  for (const service of Object.keys(program.services) as Service[])
    strongNames[service] = found.strongName(service) ?? strongNames[service];
  return { permutation: found.permutation, strongNames };
}
