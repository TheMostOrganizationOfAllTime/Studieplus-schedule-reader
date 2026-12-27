import { AlarmEngine } from "../../modules/alarm-engine";
import { languageFor } from "../i18n/languages";
import { DEFAULT_INSTNR } from "../lib/unilogin";
import type { Config } from "../types";

export const defaultConfig: Config = {
  language: languageFor(AlarmEngine?.phoneLanguage()),
  enabled: true,
  useLogin: true,
  username: "",
  password: "",
  utoken: null,
  strongName: "",
  permutation: "",
  instnr: DEFAULT_INSTNR,
  url: "",
  classes: [],
  ignored: {
    rooms: [
      "Virtuel C",
      "Virtuel S",
      "Virtuel T1",
      "Virtuel V",
      "Virtuelt",
      "Virtuel T2",
      "Virtuel T3",
    ],
    subjects: [],
    teachers: [],
  },
  skippedLessons: [],
  prep: 30,
  base: 30,
  conditionalOffset: {},
  notComing: { registerAbsence: false, alwaysShow: false },
  registeredAbsence: null,
  scheduleUpdate: {
    mode: "times",
    interval: "03:00",
    times: ["16:00"],
    checkBefore: 60,
    lastCheck: 5,
  },
  night: { from: "23:00", to: "07:00" },
  assignmentUpdate: {
    mode: "interval",
    interval: "02:00",
    times: ["08:00", "16:00", "20:00"],
    atNight: false,
  },
  alarm: {
    sound: null,
    vibrate: true,
    fadeIn: 30,
    snooze: 9,
    ringFor: 10,
    volume: null,
  },
  notifications: {
    homework: { enabled: true, silent: true, target: "next", whenNone: false },
    morning: { enabled: true, silent: true },
    invitations: { enabled: true, silent: true },
    deadlines: { enabled: false, silent: true, before: 48, earlier: false, perHour: 12, beforeNight: 3 },
    evaluations: { enabled: false, silent: true, showGrade: true },
    problems: { enabled: true, silent: true },
  },
  keepHistory: false,
  scheduleView: "day",
};
