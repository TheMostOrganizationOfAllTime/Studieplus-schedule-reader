import type { DeadlineSettings } from "../../../lib/deadlines";
import type { AssignmentCheckSettings, RoutineSettings } from "../../../lib/wake";
import type { Night } from "../../../lib/times";
import type { Language } from "./i18n/languages";

export interface ScheduleUpdateSettings extends RoutineSettings {
  /** Minutes before the alarm, see CheckSettings in lib/wake.ts. */
  checkBefore: number;
  lastCheck: number;
}

export interface AlarmSettings {
  /** null: the phone's default alarm sound. */
  sound: { uri: string; title: string } | null;
  vibrate: boolean;
  /** Seconds until the alarm reaches full volume. 0 = right away. */
  fadeIn: number;
  /** Minutes. 0 = no snooze button. */
  snooze: number;
  /** Minutes before an unanswered alarm snoozes itself. */
  ringFor: number;
  /** Percent, or null to use the phone's alarm volume. */
  volume: number | null;
}

export interface NotificationSettings {
  enabled: boolean;
  silent: boolean;
}

export interface Config {
  language: Language;
  enabled: boolean;
  useLogin: boolean;
  username: string;
  password: string;
  utoken: string | null;
  strongName: string;
  permutation: string;
  /** The school's number at Studie+. */
  instnr: string;
  url: string;
  classes: string[];
  ignored: {
    rooms: string[];
    subjects: string[];
    teachers: string[];
  };
  /** Single lessons the user skips, see lessonKey in lib/wake.ts. */
  skippedLessons: string[];
  prep: number; // minutes from waking up to leaving
  base: number; // minutes of travel
  conditionalOffset: Record<string, string>;
  scheduleUpdate: ScheduleUpdateSettings;
  /** When there are no notifications about deadlines, and usually no checks of the assignments. */
  night: Night;
  /** For the notifications about them. */
  assignmentUpdate: AssignmentCheckSettings;
  alarm: AlarmSettings;
  notifications: {
    homework: NotificationSettings & {
      target: "next" | "tomorrow";
      whenNone: boolean;
    };
    morning: NotificationSettings;
    /** This and the next two need a personal login. */
    invitations: NotificationSettings;
    deadlines: NotificationSettings & DeadlineSettings;
    evaluations: NotificationSettings & { showGrade: boolean };
    problems: NotificationSettings;
  };
  /** Class server only: keep days that have passed. */
  keepHistory: boolean;
  scheduleView: "day" | "week";
}

/** True once the app has what it needs to fetch a schedule. */
export const isSetUp = (c: Config): boolean =>
  c.useLogin ? !!c.utoken : c.url.trim() !== "" && c.classes.length > 0;
