// Updates of the app itself. GitHub is asked now and then whether there is one. Android can install it from here, the
// iPhone can't.

import { File, Paths } from "expo-file-system";
import { useEffect, useSyncExternalStore } from "react";
import { AlarmEngine } from "../../modules/alarm-engine";
import { isNewer, newestRelease, type Release } from "../../../lib/versions";
import appJson from "../../app.json";
import { getConfig } from "../config/store";

export const APP_VERSION = appJson.expo.version;

interface Known {
  checkedAt: string;
  release: Release;
}

const file = () => new File(Paths.document, "newest-version.json");
let known: Known | null | undefined;
const listeners = new Set<() => void>();

function readKnown(): Known | null {
  try {
    return JSON.parse(file().textSync()) as Known;
  } catch {
    return null; // never asked
  }
}

/** The newest version, or null if this is it or nobody knows. */
export function availableUpdate(): Release | null {
  if (known === undefined) known = readKnown();
  return known && isNewer(known.release.version, APP_VERSION) ? known.release : null;
}

const HOUR = 3_600_000;
let running: Promise<void> | null = null;

/** Asks GitHub, unless it was asked less than `hours` ago. */
export async function lookForUpdate(hours = 0): Promise<void> {
  availableUpdate(); // reads what is known
  if (known && Date.now() - new Date(known.checkedAt).getTime() < hours * HOUR) return;
  running ??= newestRelease()
    .then((release) => {
      known = { checkedAt: new Date().toISOString(), release };
      const f = file();
      if (!f.exists) f.create();
      f.write(JSON.stringify(known));
      listeners.forEach((l) => l());
    })
    .finally(() => (running = null));
  return running;
}

/** The newest version, kept up to date while something on the screen shows it. */
export function useAvailableUpdate(hours = 12): Release | null {
  useEffect(() => {
    lookForUpdate(hours).catch((e) => console.warn("Could not look for an update", e));
  }, [hours]);
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), availableUpdate);
}

/** Whether the app can install updates itself. */
export const installsUpdates = !!AlarmEngine?.startUpdate;

/** Downloads and installs a version, because the user asked for it. */
export const installUpdate = async ({ version, apk }: Release): Promise<void> => {
  if (apk) await AlarmEngine?.startUpdate?.(apk.url, version, false, false);
};

/** Part of a background check: keeps the app up to date if the user wants that. */
export async function updateAutomatically(): Promise<void> {
  const { automatic, wifiOnly } = getConfig().appUpdate;
  if (!automatic || !AlarmEngine?.startUpdate || !AlarmEngine.canUpdate?.()) return;
  await lookForUpdate(12);
  const release = availableUpdate();
  if (release?.apk) await AlarmEngine.startUpdate(release.apk.url, release.version, true, wifiOnly);
}
