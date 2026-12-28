import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { Config } from "../types";
import { defaultConfig } from "./defaults";

const CONFIG_KEY = "config";
const PASSWORD_KEY = "unilogin-password";

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Saved settings on top of the defaults, so settings added in an update get their default value. */
function withDefaults<T>(defaults: T, saved: unknown): T {
  if (!isObject(defaults) || !isObject(saved))
    return (saved === undefined ? defaults : saved) as T;
  const merged: Record<string, unknown> = { ...defaults, ...saved };
  for (const key of Object.keys(defaults))
    merged[key] = withDefaults(defaults[key], saved[key]);
  return merged as T;
}

let savedPassword: string | null = null;

async function loadPassword(): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(PASSWORD_KEY)) ?? "";
  } catch {
    savedPassword = ""; // the other settings are still good, and saving them must not remove it
    return "";
  }
}

export async function loadConfig(): Promise<Config> {
  const raw = await AsyncStorage.getItem(CONFIG_KEY);
  let saved: unknown;
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    saved = {};
  }
  return {
    ...withDefaults(defaultConfig, saved),
    // iOS keeps the password when the app is deleted. The first save then removes it.
    password: raw ? await loadPassword() : "",
  };
}

export async function saveConfig(config: Config): Promise<void> {
  const { password, ...rest } = config;
  await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(rest));
  // Logging out always removes it, also when it couldn't be read.
  if (password === savedPassword && rest.username) return;
  if (password) {
    // iOS: also readable while the phone is locked, for the checks at night.
    await SecureStore.setItemAsync(PASSWORD_KEY, password, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  }
  else await SecureStore.deleteItemAsync(PASSWORD_KEY);
  savedPassword = password;
}
