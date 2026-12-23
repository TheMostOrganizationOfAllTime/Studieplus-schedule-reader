import { dirname, join, resolve } from "node:path";

// Default: the folder of the entry script (cli.ts, server.ts, run-login.ts...).
// The Docker image sets DATA_DIR, so that the data outlives the container.
let dir = resolve(process.env.DATA_DIR || dirname(resolve(process.argv[1] ?? ".")));

/** Override where config.json and the other data files live. Call once at startup. */
export function setDataDir(path: string): void {
  dir = resolve(path);
}

/** Path to a data file in the running app's folder. */
export const dataPath = (...parts: string[]): string => join(dir, ...parts);
