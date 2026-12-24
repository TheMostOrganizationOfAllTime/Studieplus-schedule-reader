// The native half of the app: alarms, notifications, widgets and background checks.
// It works from the last plan it was given, so the alarm rings even if no JavaScript runs.

import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";
import type { PlannedCheck, PlannedHomework, PlannedWake } from "../../../../lib/wake";
import type { Language } from "../../src/i18n/languages";
import type { AlarmSettings, NotificationSettings } from "../../src/types";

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

export interface Plan {
  /** For the texts that the native half has itself. */
  language: Language;
  wakes: PlannedWake[];
  homework: PlannedHomework[];
  checks: PlannedCheck[];
  days: PlanDay[];
  alarm: AlarmSettings;
  channels: Record<"homework" | "morning" | "problems", NotificationSettings>;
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

export type SettingsPage = "exactAlarms" | "fullScreen" | "background" | "notifications";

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
  notifyProblem(title: string, text: string): void;
  /** iOS only: ends the background check that <ScheduleCheck/> was started for. */
  finishCheck?(): void;
  /** iOS only: the lesson that was just tapped in the widget, once. */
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
