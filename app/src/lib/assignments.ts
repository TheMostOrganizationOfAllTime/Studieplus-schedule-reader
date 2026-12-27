// What the assignment screens can do: read assignments through the personal login, keep the last
// overview on the phone, and change groups and files. Nothing here hands an assignment in.

import { getDocumentAsync, type DocumentPickerAsset } from "expo-document-picker";
import { File, FileMode, Paths } from "expo-file-system";
import { fetch } from "expo/fetch";
import { timeoutSignal } from "../../../lib/apiCore";
import {
  freeFileName, getAssignment, getAssignments, getFiles, getGroupStatus, uploadFile,
  type Assignment, type FolderKind, type GroupStatus, type Resource,
} from "../../../lib/assignments";
import { RefusedError } from "../../../lib/program";
import type { Config as LibConfig } from "../../../lib/types";
import { getConfig } from "../config/store";
import { exclusive, ownerOf, withSession } from "./updateSchedule";

export interface StoredAssignments {
  updatedAt: Date;
  assignments: Assignment[];
}

const storedFile = () => new File(Paths.document, "assignments.json");

const dateOf = (text: unknown): Date | null => (typeof text === "string" ? new Date(text) : null);

const fromJSON = (a: Assignment): Assignment => ({
  ...a,
  deadline: dateOf(a.deadline),
  closesAt: dateOf(a.closesAt),
  handedInAt: dateOf(a.handedInAt),
  feedback: a.feedback && { ...a.feedback, at: dateOf(a.feedback.at) },
});

/** The overview from last time. Null if there is none, or if it belongs to someone else. */
export async function loadStored(): Promise<StoredAssignments | null> {
  try {
    const file = storedFile();
    if (!file.exists) return null;
    const data = JSON.parse(await file.text());
    if (data.owner !== ownerOf(getConfig())) return null;
    return { updatedAt: new Date(data.updatedAt), assignments: data.assignments.map(fromJSON) };
  } catch {
    return null;
  }
}

/** For calls that only read. Studie+ can also refuse those because the login is too old. */
export const read = <T>(work: (cfg: LibConfig) => Promise<T>): Promise<T> =>
  exclusive(() => withSession(work, (e) => e instanceof RefusedError));

/** For calls that change something. */
export const change = <T>(work: (cfg: LibConfig) => Promise<T>): Promise<T> => exclusive(() => withSession(work));

export async function updateAssignments(): Promise<StoredAssignments> {
  const owner = ownerOf(getConfig());
  const assignments = await read(getAssignments);
  const updatedAt = new Date();
  const file = storedFile();
  if (!file.exists) file.create();
  file.write(JSON.stringify({ owner, updatedAt, assignments }));
  return { updatedAt, assignments };
}

export interface Details {
  assignment: Assignment;
  /** Null if it isn't a group assignment. */
  group: GroupStatus | null;
  files: Record<FolderKind, Resource[]>;
}

/** The newest version of an assignment, with everything the overview doesn't have. */
export const loadDetails = (id: number): Promise<Details> =>
  read(async (cfg) => {
    // First on its own, so an old login is only renewed once.
    const assignment = await getAssignment(cfg, id);
    const [group, task, own, corrected] = await Promise.all([
      assignment.isGroup ? getGroupStatus(cfg, assignment) : null,
      getFiles(cfg, assignment, "task"),
      getFiles(cfg, assignment, "own"),
      getFiles(cfg, assignment, "corrected"),
    ]);
    return { assignment, group, files: { task, own, corrected } };
  });

// ───────────────────────── uploading ─────────────────────────

/** Asks for files with the phone's own file picker. Empty if the user changes their mind. */
export async function pickFiles(): Promise<DocumentPickerAsset[]> {
  const result = await getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  return result.canceled ? [] : result.assets;
}

/** Uploads a picked file under a name that isn't in `taken`, and returns that name. */
export async function uploadPicked(
  id: number,
  picked: DocumentPickerAsset,
  taken: string[],
  onProgress: (fraction: number) => void,
): Promise<string> {
  const file = new File(picked.uri);
  try {
    // Only this waits for its turn. A long upload must not hold up the check before the alarm.
    const { cfg, assignment } = await read(async (cfg) => ({ cfg, assignment: await getAssignment(cfg, id) }));
    const name = freeFileName(picked.name, taken);
    const handle = file.open(FileMode.ReadOnly);
    try {
      await uploadFile(
        cfg,
        assignment,
        {
          name,
          size: file.size,
          md5: hexToBase64(file.info({ md5: true }).md5 ?? ""),
          read: async (offset, length) => {
            handle.offset = offset;
            return handle.readBytes(length);
          },
        },
        sendPart,
        onProgress,
      );
    } finally {
      handle.close();
    }
    return name;
  } finally {
    // The picker made a copy for us.
    if (file.exists) file.delete();
  }
}

const PART_TIMEOUT_MS = 15 * 60_000;

async function sendPart(url: string, headers: Record<string, string>, body: Uint8Array<ArrayBuffer>) {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", ...headers },
    body,
    credentials: "omit",
    signal: timeoutSignal(PART_TIMEOUT_MS),
  });
  return response.ok ? response.headers.get("ETag") : null;
}

const hexToBase64 = (hex: string): string =>
  btoa((hex.match(/../g) ?? []).map((byte) => String.fromCharCode(parseInt(byte, 16))).join(""));
