// Every text in the app. da.ts has the same ones in Danish, and TypeScript complains if one is missing.
// The alarm, notifications and widgets have their own few: values/strings.xml on Android, Texts.swift on iOS.

import { addDays, dateKey } from "../../../lib/times";
import type { Evaluation, Status } from "../../../lib/assignments";
import type { LoginFailure } from "../lib/unilogin";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const relativeDay = (d: Date, from: Date) =>
  dateKey(d) === dateKey(addDays(from, 1)) ? "tomorrow" : weekdays[d.getDay()];

const loginFailure: Record<LoginFailure, string> = {
  "invalid-username": "Incorrect username",
  "invalid-password": "Incorrect password",
  unreachable: "Couldn't reach Studie+ servers",
  internal: "Internal error",
};

/** By file name. The same names as in SoundPicker.swift. */
const iosSounds: Record<string, string> = {
  default: "The iPhone's default alarm",
  "sunrise.wav": "Sunrise (starts quietly)",
  "bells.wav": "Bells",
  "beeps.wav": "Beeps",
};

export const en = {
  /** For the date and time pickers on iOS: 24 hours and weeks from Monday. */
  locale: "en-GB",
  language: "Language",

  back: "Back",
  cancel: "Cancel",
  close: "Close",
  ok: "OK",
  on: "On",
  off: "Off",
  silent: "Silent",
  minutes: "min",
  seconds: "sec",
  days: "days",
  hours: "h",
  from: "From",
  to: "to",
  less: "less",
  more: "more",

  // ───────────────────────── dates ─────────────────────────

  weekdaysShort: weekdays.map((d) => d.slice(0, 3)),
  /** "Wed 9 Dec" */
  dayLabel: (d: Date) => `${weekdays[d.getDay()].slice(0, 3)} ${d.getDate()} ${months[d.getMonth()]}`,
  today: "today",
  tomorrow: "tomorrow",
  /** "1 h 15 min" */
  duration: (hours: number, minutes: number) =>
    [hours > 0 && `${hours} h`, (minutes > 0 || hours === 0) && `${minutes} min`].filter(Boolean).join(" "),

  /** "2 days 12 h" */
  daysAndHours: (hours: number) => {
    const days = Math.floor(hours / 24);
    const rest = hours % 24;
    return [days > 0 && `${days} ${days === 1 ? "day" : "days"}`, (rest > 0 || days === 0) && `${rest} h`].filter(Boolean).join(" ");
  },

  // ───────────────────────── notifications ─────────────────────────

  plan: {
    lesson: "Lesson",
    homeworkFor: (d: Date, from: Date) => `Homework for ${relativeDay(d, from)}`,
    noHomeworkFor: (d: Date, from: Date) => `No homework for ${relativeDay(d, from)}`,
  },
  problems: {
    loginTitle: "Log in again to keep your alarm up to date",
    login: (error: string) => `${error}. Until then the alarm follows the last schedule that was fetched.`,
    checkTitle: "Couldn't check today's schedule",
    check: (error: string) => `${error}. The alarm follows the last schedule that was fetched.`,
  },

  /** Notifications about assignments. */
  news: {
    due: (day: string, time: string, studentTime: number) =>
      `Due ${day} at ${time}${studentTime > 0 ? ` · ${studentTime} h of student time` : ""}`,
    evaluated: (title: string) => `Evaluated: ${title}`,
    rejected: (title: string) => `Rejected: ${title}`,
    grade: (grade: string) => `Grade: ${grade}`,
    forAssignment: (title: string) => `Group assignment: ${title}`,
    joining: (group: string) => `Joining ${group}…`,
    joined: (group: string) => `You have joined ${group}`,
    notJoined: (group: string) => `You haven't joined ${group}`,
    inOtherGroup: (group: string) => `You are already in ${group}.`,
    invitationGone: "The invitation is no longer there.",
    tryAgain: "Try again",
  },

  // ───────────────────────── errors ─────────────────────────

  loginFailure,
  errors: {
    internal: "Internal error",
    unreachable: "Couldn't reach Studie+",
    /** `code`: "HTTP 500", if there is one. */
    badAnswer: (code?: string) => `Studie+ didn't answer as expected${code ? ` (${code})` : ""}`,
    /** `reason` is Studie+'s own text, and can be empty. */
    refused: (reason: string) => `Studie+ didn't allow it${reason ? `: ${reason}` : ""}`,
    notLoggedIn: "Not logged in",
    loginNotAccepted: "Studie+ did not accept the new login",
    nothingChosen: "No server or classes chosen",
    server: "The server didn't send a schedule",
  },

  // ───────────────────────── the schedule ─────────────────────────

  schedule: {
    title: "Schedule",
    goToNext: "Go to next lesson",
    showDay: "Show one day",
    showWeek: "Show the whole week",
    permission: "The alarm needs a permission to work. Tap to fix it.",
    previousWeek: "Previous week",
    nextWeek: "Next week",
    chooseDate: "Choose a date",
    week: (week: number, year: number) => `Week ${week} - ${year}`,
    noLessons: "No lessons",
    noLessonsWeek: "No lessons this week",
    couldntUpdate: (error: string) => `Couldn't update: ${error}. This is the last schedule that was fetched.`,
    hint: "Tap a lesson to see more. Hold it to skip it.",
    updated: (day: string, time: string) => `Updated ${day} ${time}. Pull down to update.`,
    fetching: "Fetching the schedule…",
    couldntGet: (error: string) => `Couldn't get the schedule: ${error}\n\nPull down to try again.`,
    noMore: "There is no more schedule.\n\nThe class server only knows this week and the next.",
    notSaved: "This day wasn't saved.",
    pastNotSaved:
      "Past days aren't saved.\n\nThe class server only knows today and forward. You can save the days that pass under Settings, Advanced.",
    skipped: "Skipped",
    ignored: "Ignored",
    notComing: "Not coming",
    lessonHint: "Opens the lesson. Hold to skip it.",
  },
  alarmCard: {
    notComing: (day: string) => `Not coming ${day}`,
    notComingText: "No alarm. It turns itself back on after that.",
    alarm: (day: string, time: string) => `Alarm ${day} at ${time}`,
    none: "No alarm planned",
    nothingToGetUpFor: "No lessons to get up for this week or next.",
    turnedOff: "The alarm is turned off in the settings.",
    button: "Not coming",
    undo: "Undo",
    registered: (reason: string) => `No alarm. Studie+ has the reason: ${reason}.`,
  },
  notComing: {
    title: "Not coming",
    register: "Register absence in Studie+",
    registerHint: "Asks for a reason each time you choose “Not coming”. The widget then opens the app.",
    alwaysShow: "Always show “Not coming”",
    alwaysShowHint: "Also above the schedule when no alarm is planned. It is then about tomorrow.",
    choose: "Which reason for absence should Studie+ have for the whole day?",
    dontRegister: "Don't register absence",
    dontRegisterHint: "Only turns off the alarm",
    onlyAlarm: "Turn off the alarm",
    already: (reason: string) => `Studie+ already has a reason for this day: ${reason}.`,
    couldntLoad: (error: string) => `Couldn't get the reasons: ${error}`,
    tryAgain: "Try again",
    registering: "Registering…",
    failedTitle: "Absence not registered",
    failedText: (reason: string, error: string) =>
      `The alarm is off, but Studie+ didn't get the reason “${reason}”: ${error}`,
    undoTitle: (day: string) => `Coming ${day} after all?`,
    undoText: (reason: string | undefined) =>
      reason ? `The alarm is turned on again, and “${reason}” is removed from Studie+.` : "The alarm is turned on again.",
    undoButton: "I'm coming",
    notRemovedTitle: "Reason not removed",
    left: (reason: string, day: string) => `Studie+ still has a reason for absence ${day}: ${reason}`,
    remove: "Remove",
  },
  lesson: {
    lesson: "Lesson",
    skipping: "You are skipping this lesson. It doesn't affect your alarm.",
    ignored: "This lesson is ignored because of your settings. It doesn't affect your alarm.",
    number: (n: number) => `Lesson ${n}`,
    time: "Time",
    room: "Room",
    rooms: "Rooms",
    teacher: "Teacher",
    teachers: "Teachers",
    class: "Class",
    remark: "Remark",
    homework: "Homework",
    note: "Note",
    skip: "Skip this lesson",
    dontSkip: "Don't skip",
  },
  skipping: {
    thisLesson: "this lesson",
    backTitle: (name: string) => `Go to ${name} after all?`,
    backText: "The lesson counts again when your alarm is set.",
    backButton: "Don't skip it",
    stopTitle: (name: string) => `Stop ignoring ${name}?`,
    stopText: (name: string) => `You are ignoring every ${name} lesson.`,
    stopButton: "Stop ignoring",
    ruleTitle: (name: string) => `${name} is already ignored`,
    ruleText: "Its room or teacher is on your list under Settings, Ignored lessons.",
    skipTitle: (name: string) => `Skip ${name}?`,
    skipText: "The alarm will act as if a skipped lesson isn't there.",
    every: (name: string) => `Every ${name}`,
    onlyThis: "Only this one",
  },

  // ───────────────────────── assignments ─────────────────────────

  assignments: {
    title: "Assignments",
    assignment: "Assignment",
    toDo: "To do",
    handedIn: "Handed in",
    evaluated: "Evaluated",
    allSubjects: "All subjects",
    subject: "Subject",
    schoolYear: "School year",
    allYears: "All school years",
    upcoming: "Upcoming",
    overdue: "Past the deadline",
    noDeadline: "No deadline",
    /** Whole days until the deadline, negative after it. */
    due: (days: number) =>
      days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday"
        : days > 0 ? `in ${days} days` : `${-days} days ago`,
    group: "Group assignment",
    none: "Nothing here",
    noneToDo: "Nothing to do. Enjoy it!",
    fetching: "Fetching your assignments…",
    couldntGet: (error: string) => `Couldn't get your assignments: ${error}\n\nPull down to try again.`,
    couldntUpdate: (error: string) => `Couldn't update: ${error}. This is what was fetched last.`,
    updated: (day: string, time: string) => `Updated ${day} ${time}. Pull down to update.`,
    status: {
      open: "Not handed in",
      handedIn: "Handed in",
      evaluated: "Evaluated",
      rejected: "Rejected",
      rejectedEvaluated: "Rejected with an evaluation",
    } satisfies Record<Status, string>,
    evaluation: {
      passFail: "Passed / not passed",
      sevenStep: "7-point scale",
      letters: "Letters",
      oral: "Oral",
      written: "Written",
      ib: "IB",
      none: "None",
    } satisfies Record<Evaluation, string>,
    statusLabel: "Status",
    deadline: "Deadline",
    closesAt: "Closes",
    handedInAt: "Handed in",
    teacher: "Teacher",
    unit: "Unit",
    studentTime: "Student time",
    hours: (n: string) => `${n} h`,
    evaluationLabel: "Evaluation",
    grade: "Grade",
    comment: "Comment",
    description: "Description",
    noDescription: "Your teacher didn't write a description.",
    taskFiles: "Files from your teacher",
    correctedFiles: "Corrected files",
    ownFiles: "Your files",
    groupFiles: "Your group's files",
    noFiles: "No files yet.",
    upload: "Upload files",
    uploading: (name: string, percent: number) => `Uploading ${name}… ${percent}%`,
    uploadNote: "Uploading a file doesn't hand the assignment in.",
    needsGroup: "You can upload files once you are in a group.",
    fileActions: (name: string) => `Rename or delete ${name}`,
    renameTitle: "Rename file",
    rename: "Rename",
    delete: "Delete",
    deleteTitle: (name: string) => `Delete ${name}?`,
    deleteText: "It is removed from Studie+ and can't be brought back.",
    yourGroup: "Your group",
    noGroup: "You aren't in a group. Create one, or ask someone to invite you to theirs.",
    noGroupClosed: "You weren't in a group.",
    invited: "Invited, hasn't answered",
    createGroup: "Create a group",
    groupName: "Name of the group",
    groupNameRule: "Up to 20 characters. Æ, ø and å count as two.",
    create: "Create",
    invite: "Invite classmates",
    inviteTitle: "Who do you want to invite?",
    inviteButton: (n: number) => (n > 0 ? `Invite ${n}` : "Invite"),
    /** When an invitation is also taken back. */
    save: "Save",
    search: "Search for a name",
    clearSearch: "Clear the search",
    noMatch: "No one by that name.",
    firstName: "First name",
    lastName: "Last name",
    aToZ: "A–Z",
    zToA: "Z–A",
    sortedBy: (order: string) => `Sorted ${order}. Tap to turn around.`,
    alreadyInvited: "Already invited",
    willWithdraw: "The invitation is taken back",
    deselect: (name: string) => `Deselect ${name}`,
    noOneFree: "Everyone else is already in a group or invited.",
    leave: "Leave the group",
    leaveTitle: (name: string) => `Leave ${name}?`,
    leaveText: "Files you have uploaded stay with the group. To come back, someone in the group has to invite you.",
    invitedTo: (group: string) => `You are invited to ${group}`,
    members: (names: string) => `Members: ${names}`,
    join: "Join",
    handInTitle: "Hand in",
    handInText: "You can't hand in from this app yet. Do that in Studie+.",
    openStudie: "Open in Studie+",
  },

  // ───────────────────────── settings ─────────────────────────

  settings: {
    welcome: "Welcome",
    title: "Settings",
    continue: "Continue",
    connected: "You're connected",
    connectedText: "Set how long you need in the morning, and you're done.",
    showSchedule: "Show my schedule",
    alarm: "Alarm",
    wakeMe: "Wake me for my first lesson",
    prep: "Getting ready",
    travel: "Getting to school",
    wokenBefore: (duration: string, specialCases: number) =>
      `You are woken ${duration} before your first lesson${
        specialCases > 0 ? `, except in ${specialCases} special ${specialCases === 1 ? "case" : "cases"}` : ""
      }.`,
    snooze: "Snooze",
    noSnooze: "No snooze button",
    vibrate: "Vibrate",
    sound: "Sound",
    defaultSound: "The phone's default alarm",
    tryAlarm: "Try the alarm",
    widgets: "Home screen widgets",
    addSchedule: "Add the schedule",
    addScheduleHint: "Your lessons, day by day",
    addSkip: "Add the “Not coming” button",
    addSkipHint: "Turns off the next alarm with one tap",
    addTitle: "Add it from the home screen",
    addText:
      "Hold an empty spot on the home screen, tap Edit and Add Widget, and search for Studie+ Alarm.",
    addScheduleName: "It is called “Schedule” and comes in two sizes.",
    addSkipName: "It is called “Not coming tomorrow”.",
    more: "More",
    login: (username: string) => `Unilogin: ${username}`,
    server: (classes: string) => `Class server: ${classes}`,
    advancedHint: "Special cases, updates, volume",
    advancedHintIos: "Special cases, updates",
  },
  iosSounds,
  readiness: {
    title: "Make sure the alarm works",
    notifications: "Notifications are off. Without them the alarm can't show on the screen.",
    notificationsIos: "Notifications are off, so you won't hear about homework or your first lesson.",
    allowNotifications: "Allow notifications",
    alarms: "The app may not set exact alarms, so you could be woken late.",
    alarmsIos: "The app may not set alarms, so it can't wake you.",
    allowAlarms: "Allow exact alarms",
    allowAlarmsIos: "Allow alarms",
    fullScreen: "The alarm can't cover the lock screen.",
    allowFullScreen: "Allow full screen",
    background: "Android may stop the app to save battery, and then it can't check for changes at night.",
    backgroundIos: "Background App Refresh is off, so the app can't check for changes on its own.",
    allowBackground: "Allow in the background",
  },
  account: {
    title: "Schedule source",
    where: "Where is your schedule?",
    loginText:
      "Your own schedule straight from Studie+, with homework and notes, and as far back and forward as you like.",
    serverText:
      "Without a login the app knows less: only this week and the next, and it can be slightly off until the check right before your alarm.",
    myUnilogin: "My Unilogin",
    classServer: "Class server",
    warningTitle: "Be careful with your password",
    warningText:
      "You are about to type a password into an app that isn't made by the company that password belongs to. Only continue if you trust this app.",
    understand: "I understand",
    uniloginText:
      "The same login you use for Studie+. Your password is stored encrypted on this phone and only sent to Unilogin.",
    warning:
      "Be careful with your password: this app isn't made by the company it belongs to. Only continue if you trust this app.",
    username: "Username",
    password: "Password",
    logIn: "Log in",
    logInAgain: "Log in again",
    loggingIn: "Logging in…",
    loggedIn: "You are logged in.",
    classServerText: "The address of a server that runs this project, and the classes you are in.",
    address: "Address",
    serverDown: "Server inaccessible",
    classes: "Classes",
    addClass: "Add a class",
  },
  notifications: {
    title: "Notifications",
    homework: "Homework",
    homeworkText: "When your last lesson of the day is over: the homework for the next school day.",
    showFor: "Show homework for",
    nextDay: "Next school day",
    onlyTomorrow: "Only tomorrow",
    whenNone: "Also when there is none",
    firstLesson: "First lesson",
    firstLessonText: "When the alarm rings: what your first lesson is, where and when.",
    deadlines: "Deadlines",
    deadlinesText:
      "One notification for each assignment, with a timer that counts down to the deadline. It goes away when you have handed in or swipe it away.",
    deadlinesTextIos:
      "One notification for each assignment. When 8 hours are left, a timer on the lock screen counts down to the deadline, if you have opened the app since the assignment was given.",
    before: "How long before",
    earlier: "Earlier for more student time",
    earlierHint: "So you hear about the big assignments first",
    perHour: "Extra time",
    perHourHint: "For every student hour",
    earlierExample: (none: string, studentTime: number, some: string) =>
      `No student time: ${none} before.\n${studentTime} h of student time: ${some} before.`,
    beforeNight: "Before the night",
    beforeNightHint: (last: string, morning: string) => `What would come between ${last} and ${morning} comes at ${last}`,
    night: "Night",
    nightText: "No new notifications about deadlines, and the app doesn't look for news about assignments unless you choose that under Advanced.",
    invitations: "Group invitations",
    invitationsText:
      "When someone invites you to their group, with a button to join it. Under Advanced you choose how often the app looks for them.",
    evaluations: "Evaluations",
    evaluationsText: "When a teacher has evaluated an assignment. Under Advanced you choose how often the app looks.",
    showGrade: "Show the grade",
    problems: "Problems",
    problemsText: "When the app couldn't check your schedule before the alarm, or has to be logged in again.",
  },
  ignored: {
    title: "Ignored lessons",
    none: "None",
    text: "Ignored lessons don't wake you. They stay in the schedule, faded. To skip just one lesson, hold it in the schedule.",
    subjects: "Subjects",
    addSubject: "Add a subject",
    subjectsText: "“Biologi” ignores every level, “Biologi B” only that one.",
    teachers: "Teachers",
    addTeacher: "Add a teacher",
    rooms: "Rooms",
    addRoom: "Add a room",
    roomsText: "A lesson that is also in another room still counts.",
  },
  advanced: {
    title: "Advanced",
    specialCases: "Special cases",
    specialCasesText: "Replace the usual time when your first lesson starts at a certain time.",
    ringing: "Ringing",
    ringingIos:
      "The alarm rings until you stop or snooze it, also when the phone is on silent. Its volume is the ringtone volume, which you find in the iPhone's settings under Sounds & Haptics.",
    fadeIn: "Fade in",
    fadeInHint: "Time to reach full volume",
    giveUp: "Give up after",
    giveUpHint: "If you don't react, it snoozes and tries again until your lesson starts",
    ownVolume: "Own volume",
    ownVolumeHint: "Otherwise the phone's alarm volume is used",
    volume: "Volume",
    school: "School",
    schoolText: "The school's number at Studie+. 281075 is Aarhus Tech. Log in again after changing it.",
    number: "Number",
    schoolNumber: "School number",
    pastDays: "Past days",
    saveDays: "Save days that have passed",
    saveDaysHint: "The class server forgets them. Only counts from when you turn this on.",
  },
  specialCases: {
    startsAt: (time: string) => `First lesson at ${time}`,
    startsBetween: (from: string, to: string) => `First lesson ${from}–${to}`,
    wakeBefore: (minutes: number) => `wake ${minutes} min before`,
    wakeAt: (time: string) => `wake at ${time}`,
    ifFirst: "If the first lesson starts…",
    atTime: "At a time",
    withinRange: "Within a range",
    to: "to",
    wakeMe: "…wake me",
    before: "X min before",
    minutesBefore: "minutes before",
    rangeError: "The range must end after it starts",
    minutesError: "Enter a whole number of minutes",
  },
  updates: {
    title: "Schedule updates",
    text: "When the app looks for changes on its own. It also checks right before the homework notification.",
    textIos:
      "When the app should look for changes on its own. The iPhone has the last word: it can be later, or not at all if you have swiped the app away. Opening the app always checks.",
    atTimes: "At times of day",
    every: "Every…",
    interval: "Update every (hh:mm)",
    lastCheck: "Last check before the alarm",
    lastCheckHint: "If your first lesson was cancelled or moved, the alarm moves too",
    firstCheck: "Early check before the alarm",
    firstCheckHint: "Finds out in time if you have to get up earlier",
    noFirstCheck: "Off. You could be woken too late if a lesson is moved forward",
    updateNow: "Update now",
    updating: "Updating…",
    updated: "Updated this and next week",
    assignments: "Assignment updates",
    assignmentsText:
      "When the app looks for new deadlines, group invitations and evaluations on its own, if you get notifications about any of them.",
    assignmentsTextIos:
      "When the app should look for new deadlines, group invitations and evaluations, if you get notifications about any of them. The iPhone has the last word, and usually does it less often.",
    nightPause: "Pause at night",
    nightPauseHint: (from: string, to: string) => `From ${from} to ${to}. You can change that under Notifications`,
    updatedAssignments: "Updated your assignments",
  },
};

export type Texts = typeof en;
