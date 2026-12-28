import type { DeadlineSettings } from "../../lib/deadlines";
import type { AssignmentCheckSettings, RoutineSettings } from "../../lib/wake";
import type { Night } from "../../lib/times";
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

/** A reason for absence that the app has registered in Studie+. */
export interface RegisteredAbsence {
  /** Whose login it was, see ownerOf in lib/updateSchedule.ts. */
  owner: string;
  date: string;
  id: number;
  reasonId: number;
  /** In Studie+'s words. */
  name: string;
  from: number;
  to: number;
  /** The user has asked to take it back, but Studie+ hasn't confirmed it. */
  removing: boolean;
}

export interface Config {
  language: Language;
  /** For the app and its widgets. */
  darkMode: boolean;
  enabled: boolean;
  useLogin: boolean;
  username: string;
  password: string;
  utoken: string | null;
  /** Why Unilogin no longer accepts the login that was used until now. The app still follows the last schedule. */
  loginProblem: "invalid-username" | "invalid-password" | null;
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
  notComing: {
    /** Personal login only: ask which reason for absence to register in Studie+. */
    registerAbsence: boolean;
    /** Show the button when no alarm is planned too. */
    alwaysShow: boolean;
  };
  registeredAbsence: RegisteredAbsence | null;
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
  /** Updates of the app itself. Android only. */
  appUpdate: { automatic: boolean; wifiOnly: boolean };
  /** Class server only: keep days that have passed. */
  keepHistory: boolean;
  scheduleView: "day" | "week";
}

/** True once the app has what it needs to fetch a schedule. */
export const isSetUp = (c: Config): boolean =>
  c.useLogin ? !!c.utoken : c.url.trim() !== "" && c.classes.length > 0;

/** True if there is something to show: also when a login that worked before was rejected. */
export const isUsable = (c: Config): boolean => isSetUp(c) || (c.useLogin && c.loginProblem !== null);
