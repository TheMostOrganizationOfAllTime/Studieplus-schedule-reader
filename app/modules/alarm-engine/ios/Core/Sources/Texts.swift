import Foundation

/// The texts that Swift shows itself, in the language chosen in the app. That can be another one than the iPhone's,
/// so iOS can't pick them. The rest comes with the plan from src/i18n.
public struct Texts: Sendable {
  public let locale: String
  public let dayFormat: String
  public let today: String
  public let tomorrow: String

  public let lesson: String
  public let testAlarm: String
  public let stop: String
  public let snooze: String
  public let snoozed: String
  public let turnOff: String

  public let schedule: String
  public let scheduleDescription: String
  public let skip: String
  public let skipDescription: String
  public let noAlarm: String
  public let tapToUndo: String
  public let noLessons: String
  public let unknownDay: String
  public let previousDay: String
  public let nextDay: String

  public let deadlinePassed: String

  public let alarmSound: String
  public let cancel: String
  public let done: String
  /// By file name. The same names as in src/i18n.
  public let sounds: [String: String]

  public let firstLesson: @Sendable (String) -> String
  public let alarmAt: @Sendable (String) -> String
  public let coming: @Sendable (String) -> String
  public let notComing: @Sendable (String) -> String
  public let dayNotComing: @Sendable (String) -> String

  /// English for a language it doesn't know, and for plans from before there was a choice.
  public static func of(_ language: String?) -> Texts { all[language ?? ""] ?? english }

  private static let all = ["en": english, "da": danish]

  private static let english = Texts(
    locale: "en_US_POSIX", dayFormat: "EEE d MMM", today: "today", tomorrow: "tomorrow",
    lesson: "Lesson", testAlarm: "This is a test", stop: "Stop", snooze: "Snooze", snoozed: "Snoozed", turnOff: "Turn off",
    schedule: "Schedule", scheduleDescription: "Your lessons, one day at a time",
    skip: "Not coming tomorrow",
    skipDescription: "Tap to turn off the alarm for the next school day, for example when you're sick. Tap again to undo. It turns itself back on.",
    noAlarm: "No alarm planned", tapToUndo: "Tap to undo",
    noLessons: "No lessons", unknownDay: "Open the app to see this day", previousDay: "Previous day", nextDay: "Next day",
    deadlinePassed: "The deadline has passed",
    alarmSound: "Alarm sound", cancel: "Cancel", done: "Done",
    sounds: [
      "default": "The iPhone's default alarm", "sunrise.wav": "Sunrise (starts quietly)", "bells.wav": "Bells",
      "beeps.wav": "Beeps",
    ],
    firstLesson: { "First lesson: \($0)" }, alarmAt: { "Alarm \($0)" },
    coming: { "Coming \($0)" }, notComing: { "Not coming \($0)" }, dayNotComing: { "\($0) · not coming" }
  )

  private static let danish = Texts(
    locale: "da_DK", dayFormat: "EEE d. MMM", today: "i dag", tomorrow: "i morgen",
    lesson: "Lektion", testAlarm: "Det her er en test", stop: "Stop", snooze: "Udsæt", snoozed: "Udsat", turnOff: "Slå fra",
    schedule: "Skema", scheduleDescription: "Dine lektioner, én dag ad gangen",
    skip: "Kommer ikke i morgen",
    skipDescription: "Tryk for at slå alarmen fra til næste skoledag, for eksempel når du er syg. Tryk igen for at fortryde. Den slår sig selv til igen.",
    noAlarm: "Ingen alarm planlagt", tapToUndo: "Tryk for at fortryde",
    noLessons: "Ingen lektioner", unknownDay: "Åbn appen for at se denne dag", previousDay: "Forrige dag", nextDay: "Næste dag",
    deadlinePassed: "Fristen er gået",
    alarmSound: "Alarmlyd", cancel: "Annuller", done: "OK",
    sounds: [
      "default": "iPhones standardalarm", "sunrise.wav": "Solopgang (starter stille)", "bells.wav": "Klokker",
      "beeps.wav": "Bip",
    ],
    firstLesson: { "Første lektion: \($0)" }, alarmAt: { "Alarm \($0)" },
    coming: { "Kommer \($0)" }, notComing: { "Kommer ikke \($0)" }, dayNotComing: { "\($0) · kommer ikke" }
  )
}
