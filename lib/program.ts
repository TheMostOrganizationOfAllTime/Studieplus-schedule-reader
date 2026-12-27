// Calls the services behind Studie+'s pages. Each page is a program of its own, with its own services and version.

import { post, timeoutSignal, type Endpoint } from "./apiCore.ts";
import { buildRequest, GwtReader, type GwtWriter } from "./gwt.ts";
import { ScheduleError, type Config } from "./types.ts";

/** What Studie+ checks to see that a call comes from its current version. See findVersion. */
interface Version<Service extends string> {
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

/** Studie+ understood the call but refused it. The message is Studie+'s own, or empty. */
export class RefusedError extends Error {}

export type Call<Service extends string> = (
  cfg: Config,
  service: Service,
  method: string,
  types: string[],
  write?: (w: GwtWriter) => void,
) => Promise<GwtReader>;

/** Returns the function that calls the services of a program. */
export function connect<Service extends string>(program: Program<Service>): Call<Service> {
  const { base, serviceBase, services } = program;
  let { version } = program;

  return async (cfg, service, method, types, write = () => {}) => {
    const send = () => {
      const endpoint: Endpoint = { url: serviceBase + service, base, permutation: version.permutation };
      return post(
        cfg,
        buildRequest(base, version.strongNames[service], services[service], method, types, write),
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
      version = await findVersion(cfg, program, version);
      if (JSON.stringify(version) !== known) text = await send();
      else if (text === null) throw failure;
    }

    if (text.startsWith("//EX")) throw new RefusedError(new GwtReader(text.slice(4)).messages().join(" "));
    if (!text.startsWith("//OK"))
      throw new ScheduleError(`Studie+ did not answer the request:\n  ${text.slice(0, 300)}`);
    return new GwtReader(text.slice(4));
  };
}

/** Reads from the page's own program what the current version is. */
async function findVersion<Service extends string>(
  cfg: Config,
  { base, script, services }: Program<Service>,
  version: Version<Service>,
): Promise<Version<Service>> {
  const get = async (file: string) => {
    try {
      const response = await fetch(base + file, {
        headers: { Cookie: `instnr=${cfg.instnr}; utoken=${cfg.utoken}` },
        credentials: "omit",
        signal: timeoutSignal(30_000),
      });
      return response.ok ? await response.text() : "";
    } catch (e) {
      throw new ScheduleError(`Could not reach Studie+: ${(e as Error).message}`);
    }
  };
  const permutation = /'([0-9A-F]{32})'/.exec(await get(script))?.[1];
  if (!permutation) return version;
  const page = await get(`${permutation}.cache.js`);
  const strongNames = { ...version.strongNames };
  for (const service of Object.keys(services) as Service[]) {
    const found = new RegExp(String.raw`${service}[\\'",\s]+([0-9A-F]{32})`).exec(page)?.[1];
    if (found) strongNames[service] = found;
  }
  return { permutation, strongNames };
}
