// Tells whoever uses this code how well Studie+'s answers could be read.

import { hasChanged } from "./formats.ts";
import { GwtReader } from "./gwt.ts";

/**
 * expected:   as when this version was made.
 * differs:    the same, but the two ways to read it don't agree about something other than the times.
 * adapted:    Studie+ changed something, and the new format was read from its page.
 * guessed:    the lessons were found by searching for patterns. Some can be missing.
 * unreadable: no schedule could be made out of the answer.
 */
export type FormatState = "expected" | "differs" | "adapted" | "guessed" | "unreadable";

export interface FormatReport {
  state: FormatState;
  /** The types that changed. Nothing in a report is about the user, so it can be sent to others. */
  types: string[];
  problem: string;
}

/** Whether the answer has types that changed since this version was made. */
export const hasChangedTypes = (answer: string): boolean => new GwtReader(answer.slice(4)).types.some(hasChanged);

let listener: (report: FormatReport) => void = () => {};

/** Only one can listen: the app or the server. Called for every schedule that is read. */
export function onFormatReport(fn: (report: FormatReport) => void): void {
  listener = fn;
}

export function reportFormat(state: FormatState, answer: string, problem = ""): void {
  let types: string[] = [];
  try {
    const reader = new GwtReader(answer.slice(4));
    types = [...reader.types.filter(hasChanged), ...reader.unknownTypes];
  } catch {
    // Then the problem says it.
  }
  listener({ state: state === "expected" && types.length > 0 ? "adapted" : state, types: [...new Set(types)], problem });
}
