import { dayFromJSON, type Day } from "../../../../lib/types";
import { LIST_NAMES, saveList, type Lists } from "../config/lists";
import { text } from "../i18n";

const TIMEOUT_MS = 8000;
const PRECISE_TIMEOUT_MS = 120_000;

/** "192.168.1.5:3000/" -> "http://192.168.1.5:3000" */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

async function get(url: string, timeout = TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** True only if <url>/api answers with status 200. */
export async function pingServer(baseUrl: string): Promise<boolean> {
  try {
    return (await get(`${normalizeUrl(baseUrl)}/api`)).status === 200;
  } catch {
    return false;
  }
}

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * Fetches /api/teachers, /api/rooms and /api/classes. Each one that succeeds
 * and is a string[] gets saved to its json file. Returns what was saved.
 */
export async function syncLists(baseUrl: string): Promise<Partial<Lists>> {
  const root = normalizeUrl(baseUrl);
  const saved: Partial<Lists> = {};
  await Promise.all(
    LIST_NAMES.map(async (name) => {
      try {
        const res = await get(`${root}/api/${name}`);
        if (res.status !== 200) return;
        const data: unknown = await res.json();
        if (!isStringArray(data)) return;
        saveList(name, data);
        saved[name] = data;
      } catch {
        // this list just isn't updated
      }
    }),
  );
  return saved;
}

/** The schedule of a set of classes: this week and the next, from today on. Days without lessons are left out. */
export async function fetchClassSchedule(
  baseUrl: string,
  classes: string[],
  precise: boolean,
): Promise<Day[]> {
  const root = normalizeUrl(baseUrl);
  if (!root || classes.length === 0) throw new Error(text().errors.nothingChosen);
  const query = classes.map((c) => `class=${encodeURIComponent(c)}`).join("&");
  // "newestSchedule" makes the server compare its copy with Studie+, which can take minutes. It is
  // therefore only used right before the alarm. "student" just reads the copy.
  if (precise) {
    const newest = await getDays(`${root}/api/newestSchedule?${query}`, PRECISE_TIMEOUT_MS);
    if (newest) return newest;
  }
  const stored = await getDays(`${root}/api/student?${query}`, TIMEOUT_MS);
  if (!stored) throw new Error(text().errors.server);
  return stored;
}

async function getDays(url: string, timeout: number): Promise<Day[] | null> {
  try {
    const res = await get(url, timeout);
    if (res.status !== 200) return null;
    const data: unknown = await res.json();
    return Array.isArray(data) ? data.map(dayFromJSON) : null;
  } catch {
    return null;
  }
}
