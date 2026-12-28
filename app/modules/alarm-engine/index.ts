// The native half of the app: alarms, notifications, widgets and background checks.
// It works from the last plan it was given, so the alarm rings even if no JavaScript runs.

import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";
import type { PlannedCheck, PlannedHomework, PlannedWake } from "../../../lib/wake";
import type { Language } from "../../src/i18n/languages";
import type { AlarmSettings, Config, NotificationSettings } from "../../src/types";

/** A lesson as the widget draws it. */
export interface PlanLesson {
  key: string;
  start: number;
  end: number;
  time: string;
  title: string;
  teachers: string;
  rooms: string;
  kind: "homework" | "note" | "plain";
  ignored: "skip" | "rule" | null;
  cluster: number;
  lane: number;
  lanes: number;
}

export interface PlanDay {
  date: string;
  label: string;
  /** False if the schedule of this day hasn't been fetched. */
  known: boolean;
  lessons: PlanLesson[];
}

/** A notification that counts down. It is visible from `from` until the deadline, or until the user removes it. */
export interface PlanDeadline {
  /** The same for as long as the deadline isn't moved. */
  key: string;
  from: number;
  deadline: number;
  title: string;
  text: string;
  link: string;
}

/** The kinds of notifications that can be turned on and off. */
export type NotificationKind = keyof Config["notifications"];

export interface Notification {
  kind: NotificationKind;
  /** A new notification replaces an older one with the same id. */
  id: string;
  title: string;
  text: string;
  /** What a tap opens, see App.tsx. */
  link: string;
  button?: {
    title: string;
    /** Shown from the tap until the work is done. */
    waiting: string;
    /** Comes back to backgroundCheck in sync.ts, which can run without the app being open. */
    work: string;
  };
}

export interface Plan {
  /** For the texts that the native half has itself. */
  language: Language;
  /** For the widgets. */
  dark: boolean;
  wakes: PlannedWake[];
  homework: PlannedHomework[];
  deadlines: PlanDeadline[];
  checks: PlannedCheck[];
  days: PlanDay[];
  alarm: AlarmSettings;
  /** When the "not coming" widget opens the app instead of doing it itself. */
  absence: {
    /** The user wants to choose a reason first. */
    ask: boolean;
    /** The day that has a reason in Studie+, which only the app can take back. */
    registered: string | null;
  };
  channels: Record<NotificationKind, NotificationSettings>;
}

export interface EngineState {
  /** The day the user isn't coming ("2026-12-09"), or null. */
  skipDate: string | null;
  /** The next day with an alarm, also if it is skipped. */
  nextWake: { date: string; at: number; day: string; title: string; text: string } | null;
}

export interface Readiness {
  exactAlarms: boolean;
  fullScreen: boolean;
  background: boolean;
  notifications: boolean;
}

export type SettingsPage = "exactAlarms" | "fullScreen" | "background" | "notifications" | "updates";

/** A new version of the app that is on its way. */
export interface UpdateProgress {
  version: string;
  automatic: boolean;
  downloaded: boolean;
  /** The phone hasn't started the download, or has paused it. */
  waiting: boolean;
  /** How much of it has been downloaded, from 0 to 1. */
  part: number;
  failure: "DOWNLOAD" | "INSTALL" | "OTHER_KEY" | "SPACE" | "BLOCKED" | null;
}

interface AlarmEngineModule {
  /** The language the phone is set to, like "da". */
  phoneLanguage(): string;
  setPlan(plan: string, background: boolean): void;
  getState(): EngineState;
  setSkipping(skip: boolean): void;
  testAlarm(): void;
  pickSound(current: string | null): Promise<{ uri: string; title: string } | null>;
  getReadiness(): Readiness;
  openSettings(page: SettingsPage): void;
  /** False if the user has to do it. Always the case on iOS. */
  addWidget(widget: "schedule" | "skip"): boolean;
  /** `loud`: with sound, also if the user has set these notifications to silent. */
  notifyProblem(title: string, text: string, loud: boolean): void;
  /** Takes a Notification as JSON. */
  notify(notification: string): void;
  removeNotification(id: string): void;
  /** Android only, like the next two: whether the user lets the app install updates. */
  canUpdate?(): boolean;
  /** Downloads and installs a version. `automatic`: nobody is waiting for it, so it is installed when nobody notices. */
  startUpdate?(url: string, version: string, automatic: boolean, wifiOnly: boolean): Promise<void>;
  getUpdate?(): UpdateProgress | null;
  /** iOS only: ends the background check that <ScheduleCheck/> was started for. */
  finishCheck?(): void;
  /** iOS only: the link of the widget or notification that was just tapped, once. */
  takeLink?(): string | null;
  /** Android only, like closeHiddenPage. On iOS <ScheduleCheck/> has a page of its own. */
  openHiddenPage(uri: string, beforeScript: string | null, script: string | null, domains: string[]): Promise<void>;
  closeHiddenPage(): Promise<void>;
  addListener(event: "onStateChange", listener: () => void): EventSubscription;
  addListener(event: "onPageMessage", listener: (e: { data: string }) => void): EventSubscription;
  addListener(event: "onPageFailed", listener: () => void): EventSubscription;
}

/** Null on platforms without a native half. */
export const AlarmEngine = requireOptionalNativeModule<AlarmEngineModule>("AlarmEngine");
