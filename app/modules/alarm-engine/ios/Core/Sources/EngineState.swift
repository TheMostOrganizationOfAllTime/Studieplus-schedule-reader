import Foundation

/// An alarm that has been handed to iOS.
public struct ScheduledAlarm: Codable, Equatable, Sendable {
  public var id: UUID
  public var at: Double
  /// Everything the alarm was made from, to notice when it has to be replaced.
  public var signature: String
}

/// The plan and what the user did since. Everything here only depends on the time it is asked about,
/// so the widgets can draw the future in advance.
public struct EngineState: Codable, Equatable, Sendable {
  public var plan = Plan.empty
  /// The day the user isn't coming.
  public var skipDate: String?
  /// The last day whose alarm has rung or was skipped. A day never rings twice.
  public var handledDate: String?
  /// By date.
  public var scheduled: [String: ScheduledAlarm] = [:]
  /// The day the schedule widget has been moved to, and until when.
  public var widgetDate: String?
  public var widgetUntil: Double = 0

  /// When iOS shows, or has shown, the notification about a deadline. By key, like the next one.
  /// Both are missing in states from before the app had them.
  public var announced: [String: Double]?
  /// The deadlines that iOS has been asked to count down to.
  public var countdowns: Set<String>?

  public init() {}

  public var texts: Texts { .of(plan.language) }

  // ───────────────────────── alarms ─────────────────────────

  /// "Not coming" lasts until the time the alarm would have rung.
  private func skipEnd(_ date: String) -> Double {
    plan.wakes.first { $0.date == date }?.at ?? Dates.startOf(Dates.plusDays(date, 1))
  }

  /// The day the user isn't coming, unless that is over.
  public func activeSkip(_ now: Double) -> String? {
    skipDate.flatMap { skipEnd($0) > now ? $0 : nil }
  }

  /// The next day with an alarm, also if it is being skipped.
  public func nextWake(_ now: Double) -> Wake? {
    plan.wakes.first { $0.at > now && $0.date != handledDate }
  }

  /// Every alarm that iOS should know about.
  public func wakesToRing(_ now: Double) -> [Wake] {
    let skipped = activeSkip(now)
    return plan.wakes.filter { $0.at > now && $0.date != handledDate && $0.date != skipped }
  }

  /// An alarm whose time has passed while its first lesson hasn't begun yet, and that never rang.
  public func missedWake(_ now: Double) -> Wake? {
    let skipped = activeSkip(now)
    return plan.wakes.first {
      now >= $0.at && now < $0.lessonStart && $0.date != handledDate && $0.date != skipped
    }
  }

  /// Remembers which days are done. Has to happen before the plan changes, or a later plan could ring again.
  public mutating func settle(_ now: Double) {
    if let date = skipDate, activeSkip(now) == nil {
      skipDate = nil
      handledDate = date
    }
    for (date, alarm) in scheduled where alarm.at <= now {
      scheduled[date] = nil
      handledDate = max(handledDate ?? "", date)
    }
  }

  /// Takes over a new plan. Returns an alarm that should already have rung according to it.
  /// Only for `background`: someone who is changing their settings is awake.
  public mutating func replace(_ new: Plan, background: Bool, now: Double) -> Wake? {
    settle(now)
    let before = plan
    plan = new
    guard background, let missed = missedWake(now),
      !before.wakes.contains(where: { $0.date == missed.date && $0.at <= now })
    else { return nil }
    handledDate = missed.date
    return missed
  }

  /// The day that "not coming" is about: the next one with an alarm, or tomorrow if there is none.
  private func dayToSkip(_ now: Double) -> String {
    nextWake(now)?.date ?? Dates.plusDays(Dates.key(now), 1)
  }

  /// What the "not coming" widget opens in the app, if a tap needs more than the alarm. See App.tsx.
  public func skipLink(_ now: Double) -> URL? {
    if let skipped = activeSkip(now) {
      return skipped == plan.absence?.registered ? URL(string: "studiealarm://undo?date=\(skipped)") : nil
    }
    return plan.absence?.ask == true ? URL(string: "studiealarm://skip?date=\(dayToSkip(now))") : nil
  }

  /// Turns "not coming" on or off.
  public mutating func setSkipping(_ skip: Bool, now: Double) {
    settle(now)
    skipDate = skip ? dayToSkip(now) : nil
  }

  // ───────────────────────── deadlines ─────────────────────────

  public func activeDeadlines(_ now: Double) -> [Deadline] {
    (plan.deadlines ?? []).filter { $0.deadline > now }
  }

  /// The notifications that iOS should still show, and when. No time means now.
  /// Each is only shown once, unless the deadline is moved.
  public mutating func announcements(_ now: Double) -> [(deadline: Deadline, at: Double?)] {
    var times: [String: Double] = [:]
    var result: [(deadline: Deadline, at: Double?)] = []
    for d in activeDeadlines(now) {
      if d.from > now {
        times[d.key] = d.from
        result.append((d, d.from))
      } else if let shown = announced?[d.key], shown <= now {
        times[d.key] = shown
      } else {
        times[d.key] = now
        result.append((d, nil))
      }
    }
    announced = times
    return result
  }

  /// iOS stops a countdown after eight hours, and doesn't allow many at a time.
  private static let countdownHours = 8.0
  private static let maxCountdowns = 3

  /// The next deadlines that iOS hasn't been asked to count down to, and when that should start.
  public func countdownsToRequest(_ now: Double) -> [(deadline: Deadline, start: Double)] {
    activeDeadlines(now)
      .sorted { $0.deadline < $1.deadline }
      .prefix(Self.maxCountdowns)
      .filter { countdowns?.contains($0.key) != true }
      .map { ($0, max($0.from, $0.deadline - Self.countdownHours * 3_600_000)) }
  }

  /// Remembered until the deadline has passed, so a countdown that the user removed doesn't come back.
  public mutating func countdownRequested(_ key: String, now: Double) {
    countdowns = (countdowns ?? []).union([key]).intersection(activeDeadlines(now).map(\.key))
  }

  // ───────────────────────── checks ─────────────────────────

  /// iOS picks the moment itself and often takes its time, so the check before the alarm is asked for twice.
  private static let extraCheckMinutes = 120.0

  /// The earliest time at which the schedule should be fetched again.
  public func nextCheck(_ now: Double) -> Double? {
    let skipped = activeSkip(now)
    let times = plan.checks
      .filter { $0.date == nil || ($0.date != skipped && $0.date != handledDate) }
      .flatMap { $0.reason == "wake" ? [$0.at, $0.at - Self.extraCheckMinutes * 60_000] : [$0.at] }
    return times.filter { $0 > now }.min()
  }

  /// Why a check that runs now is made: "wake" when it decides about an alarm that is close, and "assignments"
  /// when it isn't time for the schedule yet.
  public func checkReason(_ now: Double) -> String {
    if let wake = wakesToRing(now).first {
      let first = plan.checks.first { $0.reason == "wake" && $0.date == wake.date }?.at ?? wake.at
      if now >= first - Self.extraCheckMinutes * 60_000 { return "wake" }
    }
    // Every check makes a new plan, so these are the ones that haven't been made. The ones for an alarm no longer
    // matter when it has rung or was skipped.
    let due = plan.checks.filter { $0.at <= now && $0.date == nil }
    return !due.isEmpty && due.allSatisfy { $0.reason == "assignments" } ? "assignments" : "routine"
  }

  // ───────────────────────── the schedule widget ─────────────────────────

  /// The same rule as defaultDay in lib/wake.ts: the day of the current or next lesson, otherwise today.
  public func defaultDate(_ now: Double) -> String {
    let next = plan.days.flatMap(\.lessons)
      .filter { !$0.isIgnored && $0.end > now }
      .min { $0.start < $1.start }
    return Dates.key(next?.start ?? now)
  }

  public func shownDate(_ now: Double) -> String {
    if let widgetDate, now < widgetUntil { return widgetDate }
    return defaultDate(now)
  }

  /// The widget goes back to its own day when the last lesson of that day is over, and at midnight.
  public func widgetRefresh(_ now: Double) -> Double {
    let midnight = Dates.startOf(Dates.plusDays(Dates.key(now), 1))
    let today = defaultDate(now)
    let over = plan.days.first { $0.date == today }?.lessons.filter { !$0.isIgnored }.map(\.end).max()
    return [midnight, over ?? midnight].filter { $0 > now }.min() ?? midnight
  }

  /// `by` 0 goes back to the default day.
  public mutating func moveWidget(by: Int, now: Double) {
    widgetDate = by == 0 ? nil : Dates.plusDays(shownDate(now), by)
    widgetUntil = widgetRefresh(now)
  }

  /// The moments at which a widget looks different although nothing was changed.
  public func widgetMoments(_ now: Double) -> [Double] {
    let until = now + 2 * 86_400_000
    let lessons = plan.days.flatMap(\.lessons).map(\.end)
    let midnights = (1...2).map { Dates.startOf(Dates.plusDays(Dates.key(now), $0)) }
    var moments = Set(lessons + plan.wakes.map(\.at) + midnights)
    if widgetDate != nil { moments.insert(widgetUntil) }
    return [now] + moments.filter { $0 > now && $0 <= until }.sorted()
  }
}
