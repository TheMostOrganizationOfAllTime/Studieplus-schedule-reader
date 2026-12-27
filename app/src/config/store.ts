// The one copy of the settings. It lives outside React because the background checks,
// which run without any screen, read and change it too.

import type { Config } from "../types";
import { loadConfig, saveConfig } from "./storage";

let current: Config | null = null;
let loading: Promise<Config> | null = null;
let saving: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

export function initConfig(): Promise<Config> {
  loading ??= loadConfig().then((c) => {
    current = c;
    listeners.forEach((l) => l());
    return c;
  });
  return loading;
}

/** Null until initConfig has finished. */
export const peekConfig = (): Config | null => current;

export function getConfig(): Config {
  if (!current) throw new Error("The settings haven't been loaded yet");
  return current;
}

export function updateConfig(patch: Partial<Config>): void {
  const next = { ...getConfig(), ...patch };
  current = next;
  saving = saving
    .then(() => saveConfig(next))
    .catch((e) => console.warn("Could not save the settings", e));
  listeners.forEach((l) => l());
}

/** Resolves when every change so far is on disk. */
export const configSaved = (): Promise<void> => saving;

export function subscribeConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
