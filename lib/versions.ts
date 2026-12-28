// Finds out from GitHub whether there is a newer version of the app.

import { timeoutSignal } from "./http.ts";

const REPOSITORY = "TheMostOrganizationOfAllTime/Studieplus-schedule-reader";
const NEWEST = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
export const RELEASES_URL = `https://github.com/${REPOSITORY}/releases/latest`;
const APK = "studieplus-alarm.apk";

export interface Release {
  /** "1.11.0" */
  version: string;
  /** What is new, on GitHub. */
  page: string;
  apk: { url: string; bytes: number } | null;
}

/** Whether version `a` is newer than `b`. Compares numbers, so 1.10 is newer than 1.9. */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const difference = (x[i] ?? 0) - (y[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The newest release. Throws if GitHub can't be reached or answers with something else. */
export async function newestRelease(): Promise<Release> {
  const res = await fetch(NEWEST, { headers: { Accept: "application/vnd.github+json" }, signal: timeoutSignal(15_000) });
  if (!res.ok) throw new Error(`GitHub answered with HTTP ${res.status}`);
  const data = (await res.json()) as {
    tag_name?: unknown;
    html_url?: unknown;
    assets?: { name: string; size: number; browser_download_url: string }[];
  };
  const version = /^v?(\d+(?:\.\d+)*)$/.exec(String(data.tag_name))?.[1];
  if (!version) throw new Error("GitHub's newest release has no version");
  const apk = data.assets?.find((a) => a.name === APK);
  return {
    version,
    page: typeof data.html_url === "string" ? data.html_url : RELEASES_URL,
    apk: apk ? { url: apk.browser_download_url, bytes: apk.size } : null,
  };
}
