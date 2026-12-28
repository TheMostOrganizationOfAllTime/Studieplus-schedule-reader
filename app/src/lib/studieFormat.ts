// What the app knows about changes to Studie+'s format: what was read from Studie+'s page, and how reading went last.

import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { onFormatReport, type FormatReport } from "../../../lib/formatReport";
import { setProgramStore } from "../../../lib/program";
import appJson from "../../app.json";

const REPOSITORY = "https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader";
export const RELEASES_URL = `${REPOSITORY}/releases/latest`;

const formatsFile = () => new File(Paths.document, "studie-formats.json");
const statusFile = () => new File(Paths.document, "studie-format-status.json");

function write(file: File, text: string): void {
  try {
    if (!file.exists) file.create();
    file.write(text);
  } catch (e) {
    console.warn(`Could not save ${file.name}`, e);
  }
}

setProgramStore({
  load: async () => (formatsFile().exists ? formatsFile().text() : null),
  save: (text) => write(formatsFile(), text),
});

export interface FormatStatus extends FormatReport {
  /** When it became like this. */
  since: string;
  /** The version of the app that found it. */
  version: string;
  /** Whether the user has had a notification about it. */
  told: boolean;
}

const VERSION = appJson.expo.version;
const FINE: FormatStatus = { state: "expected", types: [], problem: "", since: "", version: VERSION, told: true };
let status: FormatStatus | null = null;
const listeners = new Set<() => void>();

function readStatus(): FormatStatus {
  try {
    const saved = JSON.parse(statusFile().textSync()) as FormatStatus;
    // An update can have solved it.
    if (saved.version === VERSION) return saved;
  } catch {
    // Nothing has happened yet.
  }
  return FINE;
}

export const formatStatus = (): FormatStatus => (status ??= readStatus());

function setStatus(next: FormatStatus): void {
  status = next;
  write(statusFile(), JSON.stringify(next));
  listeners.forEach((l) => l());
}

onFormatReport((report) => {
  const now = formatStatus();
  if (now.state === report.state && now.problem === report.problem && now.types.join() === report.types.join()) return;
  setStatus({ ...report, since: new Date().toISOString(), version: VERSION, told: !needsAttention(report) || (now.told && now.state === report.state) });
});

/** Whether the alarm may be wrong because of it. */
export const needsAttention = ({ state }: FormatReport): boolean => state === "guessed" || state === "unreadable";

/** Gives the status once for every time it gets bad, so there is one notification about it. */
export function takeFormatProblem(): FormatStatus | null {
  const now = formatStatus();
  if (now.told) return null;
  setStatus({ ...now, told: true });
  return now;
}

export const useFormatStatus = (): FormatStatus =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), formatStatus);

/** A page on GitHub with the report filled in. It only says what changed, nothing about the user or the schedule. */
export function reportUrl({ state, types, problem, since }: FormatStatus): string {
  const body = [
    `App version: ${VERSION}`,
    `Result: ${state}`,
    `Since: ${since.slice(0, 10)}`,
    `Problem: ${problem || "none"}`,
    `Changed types: ${types.length === 0 ? "none" : ""}`,
    ...types.slice(0, 30).map((type) => `- \`${type}\``),
  ].join("\n");
  return `${REPOSITORY}/issues/new?title=${encodeURIComponent(`Studie+ format: ${state}`)}&body=${encodeURIComponent(body)}`;
}
