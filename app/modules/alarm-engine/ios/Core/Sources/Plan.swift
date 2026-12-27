import Foundation

// What src/lib/sync.ts decided. Times are epoch milliseconds, dates look like "2026-12-09".

public struct Wake: Codable, Equatable, Sendable {
  public var date: String
  public var at: Double
  public var lessonStart: Double
  public var day: String
  public var title: String
  public var text: String
}

public struct Homework: Codable, Equatable, Sendable {
  public var at: Double
  public var title: String
  public var text: String
}

public struct Deadline: Codable, Hashable, Sendable {
  /// The same for as long as the deadline isn't moved.
  public var key: String
  /// When to tell about it.
  public var from: Double
  public var deadline: Double
  public var title: String
  public var text: String
  public var link: String
}

/// See index.ts. JavaScript sends it when it finds something new.
public struct AppNotification: Codable, Equatable, Sendable {
  public struct Button: Codable, Equatable, Sendable {
    public var title: String
    public var waiting: String
    public var work: String
  }
  public var kind: String
  public var id: String
  public var title: String
  public var text: String
  public var link: String
  public var button: Button?
}

public struct Check: Codable, Equatable, Sendable {
  public var at: Double
  public var reason: String
  public var date: String?
}

public struct PlanLesson: Codable, Equatable, Sendable {
  public var key: String
  public var start: Double
  public var end: Double
  public var time: String
  public var title: String
  public var teachers: String
  public var rooms: String
  public var kind: String
  public var ignored: String?
  public var lane: Int
  public var lanes: Int

  public var isIgnored: Bool { ignored != nil }
}

public struct PlanDay: Codable, Equatable, Sendable {
  public var date: String
  public var known: Bool
  public var lessons: [PlanLesson]
}

/// Only what iOS lets an app decide. It has its own ideas about volume, vibration and how long to ring.
public struct AlarmSettings: Codable, Equatable, Sendable {
  public struct Sound: Codable, Equatable, Sendable {
    public var uri: String
    public var title: String
  }
  public var sound: Sound?
  public var snooze: Int
}

/// When the "not coming" widget opens the app instead of doing it itself.
public struct Absence: Codable, Equatable, Sendable {
  /// The user wants to choose a reason first.
  public var ask: Bool
  /// The day that has a reason in Studie+, which only the app can take back.
  public var registered: String?
}

public struct Channel: Codable, Equatable, Sendable {
  public var enabled: Bool
  public var silent: Bool
}

public struct Plan: Codable, Equatable, Sendable {
  /// Missing in plans from before there was a choice.
  public var language: String?
  /// For the widgets. Missing in plans from before the app had a dark mode.
  public var dark: Bool?
  public var wakes: [Wake]
  public var homework: [Homework]
  /// Missing in plans from before the app had them.
  public var deadlines: [Deadline]?
  public var checks: [Check]
  public var days: [PlanDay]
  public var alarm: AlarmSettings
  /// Missing in plans from before the app could register it.
  public var absence: Absence?
  public var channels: [String: Channel]

  public static let empty = Plan(
    wakes: [], homework: [], checks: [], days: [], alarm: AlarmSettings(sound: nil, snooze: 9), channels: [:]
  )

  public static func parse(_ json: String) throws -> Plan {
    try JSONDecoder().decode(Plan.self, from: Data(json.utf8))
  }
}

public enum Dates {
  private static func formatter(_ format: String, _ locale: String = "en_US_POSIX") -> DateFormatter {
    let f = DateFormatter()
    f.locale = Locale(identifier: locale)
    f.dateFormat = format
    return f
  }

  public static func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
  public static func date(_ time: Double) -> Date { Date(timeIntervalSince1970: time / 1000) }
  public static func key(_ time: Double) -> String { formatter("yyyy-MM-dd").string(from: date(time)) }
  public static func hhmm(_ time: Double) -> String { formatter("HH:mm").string(from: date(time)) }

  public static func startOf(_ key: String) -> Double {
    (formatter("yyyy-MM-dd").date(from: key) ?? Date()).timeIntervalSince1970 * 1000
  }

  public static func plusDays(_ key: String, _ days: Int) -> String {
    let moved = Calendar(identifier: .gregorian).date(byAdding: .day, value: days, to: date(startOf(key)))
    return self.key((moved ?? Date()).timeIntervalSince1970 * 1000)
  }

  /// "Wed 9 Dec"
  public static func label(_ key: String, _ texts: Texts) -> String {
    formatter(texts.dayFormat, texts.locale).string(from: date(startOf(key)))
  }

  /// "today", "tomorrow" or "Mon 14 Dec"
  public static func relative(_ key: String, _ now: Double, _ texts: Texts) -> String {
    let today = self.key(now)
    if key == today { return texts.today }
    if key == plusDays(today, 1) { return texts.tomorrow }
    return label(key, texts)
  }
}
