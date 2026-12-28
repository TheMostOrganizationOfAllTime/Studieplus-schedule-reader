import { RefusedError } from "../../../lib/program";
import { FormatError, ScheduleError } from "../../../lib/types";
import { useConfig } from "../config/ConfigContext";
import { getConfig } from "../config/store";
import type { Texts } from "./en";
import { languages } from "./languages";

/** The app's texts in the chosen language. For components, which are drawn again when it changes. */
export const useText = (): Texts => languages[useConfig().config.language].texts;

/** The same for code outside of components. */
export const text = (): Texts => languages[getConfig().language].texts;

/** Explains an error to the user. The ones from lib are written for the terminal. */
export function errorText(e: unknown): string {
  const { errors } = text();
  if (!(e instanceof Error)) return errors.internal;
  if (e instanceof RefusedError) return errors.refused(e.message);
  if (!(e instanceof ScheduleError)) return e.message;
  console.warn(e.message);
  if (e instanceof FormatError) return errors.format;
  return e.message.startsWith("Could not reach") ? errors.unreachable : errors.badAnswer(/HTTP \d+/.exec(e.message)?.[0]);
}
