#if canImport(AlarmKit)
import ActivityKit
import AlarmKit
import AppIntents
import SwiftUI
import UserNotifications
import WidgetKit

/// Travels with an alarm to the widget that shows it while it is snoozed.
public struct WakeMetadata: AlarmMetadata {
  public var title: String
  public var text: String
}

/// Turns the stored state into system alarms and notifications. Only for the app itself: iOS ties alarms to
/// the process that set them, so the widgets reach this through intents that run in the app.
public enum Engine {
  public static let stateChanged = Notification.Name("AlarmEngine.stateChanged")

  private static let lock = NSLock()
  private nonisolated(unsafe) static var work: Task<Void, Never> = Task {}

  public static func setPlan(_ plan: Plan, background: Bool) {
    let missed = Store.change { $0.replace(plan, background: background, now: Dates.now()) }
    apply(ringNow: missed)
  }

  public static func setSkipping(_ skip: Bool?) {
    let now = Dates.now()
    Store.change { $0.setSkipping(skip ?? ($0.activeSkip(now) == nil), now: now) }
    apply()
  }

  /// One at a time and in order, or two changes right after each other could both set the same alarm.
  private static func enqueue(_ body: @escaping @Sendable () async -> Void) {
    lock.withLock {
      let previous = work
      work = Task {
        await previous.value
        await body()
      }
    }
  }

  public static func apply(ringNow: Wake? = nil) {
    enqueue {
      await setAlarms(ringNow: ringNow)
      await setNotifications(morningNow: ringNow)
      await Countdowns.update()
    }
    WidgetCenter.shared.reloadAllTimelines()
    NotificationCenter.default.post(name: stateChanged, object: nil)
  }

  /// Returns when everything so far has reached iOS.
  public static func settled() async {
    let current = lock.withLock { work }
    await current.value
  }

  // ───────────────────────── alarms ─────────────────────────

  private static let testId = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!

  private static func setAlarms(ringNow: Wake?) async {
    let state = Store.change { state in
      state.settle(Dates.now())
      return state
    }
    // Setting an alarm would make iOS ask for permission, which is for the user to start. That sets them too.
    guard AlarmManager.shared.authorizationState == .authorized,
      let known = try? AlarmManager.shared.alarms else { return }
    // Alarms that are ringing or snoozed are left alone, whatever the plan says now.
    let waiting = Set(known.filter { $0.state == .scheduled }.map(\.id))
    var keep: Set<UUID> = [testId]
    var scheduled: [String: ScheduledAlarm] = [:]

    for wake in state.wakesToRing(Dates.now()) {
      let old = state.scheduled[wake.date].flatMap { waiting.contains($0.id) ? $0 : nil }
      let alarm = state.plan.alarm
      let signature = "\(wake.at)|\(wake.title)|\(wake.text)|\(alarm.sound?.uri ?? "")|\(alarm.snooze)|\(state.plan.language ?? "")"
      var current = old
      if old?.signature != signature {
        let new = ScheduledAlarm(id: UUID(), at: wake.at, signature: signature)
        do {
          try await schedule(new.id, at: wake.at, title: wake.title, text: wake.text, plan: state.plan)
          current = new
        } catch {
          // The old alarm, if there is one, is better than none.
          NSLog("AlarmEngine: could not set the alarm for %@: %@", wake.date, "\(error)")
        }
      }
      if let current {
        keep.insert(current.id)
        scheduled[wake.date] = current
      }
    }
    for id in waiting.subtracting(keep) { try? AlarmManager.shared.cancel(id: id) }
    Store.change { $0.scheduled = scheduled }

    if let ringNow {
      try? await schedule(
        UUID(), at: Dates.now() + 3000, title: ringNow.title, text: ringNow.text, plan: state.plan
      )
    }
  }

  public static func testAlarm() async throws {
    let state = Store.read()
    try? AlarmManager.shared.cancel(id: testId)
    let next = state.nextWake(Dates.now())
    try await schedule(
      testId, at: Dates.now() + 3000, title: next?.title ?? state.texts.lesson,
      text: next?.text ?? state.texts.testAlarm, plan: state.plan
    )
  }

  private static func schedule(
    _ id: UUID, at: Double, title: String, text: String, plan: Plan
  ) async throws {
    let settings = plan.alarm
    let texts = Texts.of(plan.language)
    let heading = LocalizedStringResource(stringLiteral: texts.firstLesson("\(title), \(text)"))
    let snooze = settings.snooze > 0
      ? AlarmButton(text: .init(stringLiteral: texts.snooze), textColor: .white, systemImageName: "zzz") : nil
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = .init(title: heading, secondaryButton: snooze, secondaryButtonBehavior: snooze == nil ? nil : .countdown)
    } else {
      alert = .init(
        title: heading,
        stopButton: AlarmButton(text: .init(stringLiteral: texts.stop), textColor: .white, systemImageName: "stop.circle"),
        secondaryButton: snooze, secondaryButtonBehavior: snooze == nil ? nil : .countdown
      )
    }
    let presentation = snooze == nil
      ? AlarmPresentation(alert: alert)
      : AlarmPresentation(alert: alert, countdown: .init(title: .init(stringLiteral: texts.snoozed)))
    let attributes = AlarmAttributes(
      presentation: presentation, metadata: WakeMetadata(title: title, text: text), tintColor: Palette.accent
    )
    let sound: AlertConfiguration.AlertSound =
      settings.sound.flatMap { $0.uri.hasSuffix(".wav") ? .named($0.uri) : nil } ?? .default
    _ = try await AlarmManager.shared.schedule(
      id: id,
      configuration: .init(
        countdownDuration: snooze == nil ? nil : .init(preAlert: nil, postAlert: Double(settings.snooze) * 60),
        schedule: .fixed(Dates.date(at)),
        attributes: attributes,
        sound: sound
      )
    )
  }

  /// For those who get up while the alarm is snoozed.
  public static func turnOff(_ id: UUID) {
    try? AlarmManager.shared.cancel(id: id)
  }

  // ───────────────────────── notifications ─────────────────────────

  private static let planned = "planned-"

  /// iOS shows these at their time without running the app, so all of them are handed over in advance.
  private static func setNotifications(morningNow: Wake?) async {
    let center = UNUserNotificationCenter.current()
    let state = Store.read()
    let now = Dates.now()
    let old = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(planned) }
    center.removePendingNotificationRequests(withIdentifiers: old)
    for wake in state.wakesToRing(now) {
      await notify("morning", id: "\(planned)morning-\(wake.date)", at: wake.at, state.texts.firstLesson(wake.title), wake.text)
    }
    if let wake = morningNow {
      await notify("morning", id: "morning-\(wake.date)", at: nil, state.texts.firstLesson(wake.title), wake.text)
    }
    for homework in state.plan.homework where homework.at > now {
      await notify("homework", id: "\(planned)homework-\(Int(homework.at))", at: homework.at, homework.title, homework.text)
    }

    let deadlineId = { (d: Deadline) in "\(planned)deadline-\(d.key)" }
    let current = Set(state.activeDeadlines(now).map(deadlineId))
    let gone = await center.deliveredNotifications().map(\.request.identifier)
      .filter { $0.hasPrefix("\(planned)deadline-") && !current.contains($0) }
    center.removeDeliveredNotifications(withIdentifiers: gone) // handed in or passed
    for (deadline, at) in Store.change({ $0.announcements(now) }) {
      await notify("deadlines", id: deadlineId(deadline), at: at, deadline.title, deadline.text) {
        $0.userInfo = [linkInfo: deadline.link]
      }
    }
  }

  // ───────────────────────── notifications from JavaScript ─────────────────────────

  /// What a notification carries, for when it is tapped.
  public static let linkInfo = "link"
  public static let contentInfo = "notification"
  public static let buttonAction = "button"

  public static func show(_ notification: AppNotification) {
    enqueue { await showNow(notification) }
  }

  public static func remove(_ id: String) {
    enqueue { UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id]) }
  }

  /// Until the work that belongs to the button is done.
  public static func showWaiting(_ notification: AppNotification) {
    guard let button = notification.button else { return }
    var waiting = notification
    waiting.title = button.waiting
    waiting.button = nil
    show(waiting)
  }

  private static func showNow(_ notification: AppNotification) async {
    var category: String?
    if let button = notification.button {
      // iOS wants to know every combination of buttons in advance.
      let center = UNUserNotificationCenter.current()
      let id = "button-\(button.title)"
      let action = UNNotificationAction(identifier: buttonAction, title: button.title)
      let new = UNNotificationCategory(identifier: id, actions: [action], intentIdentifiers: [])
      let known = await center.notificationCategories().filter { $0.identifier != id }
      center.setNotificationCategories(known.union([new]))
      category = id
    }
    let json = (try? JSONEncoder().encode(notification)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    await notify(notification.kind, id: notification.id, at: nil, notification.title, notification.text) {
      $0.userInfo = [linkInfo: notification.link, contentInfo: json]
      if let category { $0.categoryIdentifier = category }
    }
  }

  /// `loud`: also with sound if these notifications are set to silent.
  public static func notifyProblem(_ title: String, _ text: String, loud: Bool = false) async {
    await notify("problems", id: "problems", at: nil, title, text) {
      guard loud else { return }
      $0.sound = .default
      $0.interruptionLevel = .active
    }
  }

  private static func notify(
    _ kind: String, id: String, at: Double?, _ title: String, _ text: String,
    adjust: (UNMutableNotificationContent) -> Void = { _ in }
  ) async {
    guard let channel = Store.read().plan.channels[kind], channel.enabled else { return }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = text
    content.threadIdentifier = kind
    content.sound = channel.silent ? nil : .default
    content.interruptionLevel = channel.silent ? .passive : .active
    adjust(content)
    let trigger = at.map {
      UNTimeIntervalNotificationTrigger(timeInterval: max(1, ($0 - Dates.now()) / 1000), repeats: false)
    }
    do {
      try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    } catch {
      NSLog("AlarmEngine: could not plan a notification: %@", "\(error)")
    }
  }
}

/// The same colors as src/components/colors.ts.
public struct Palette: Sendable {
  /// What is on the lock screen looks the same in dark mode.
  public static let accent = color(0x2C6A93)

  public let background, header, warning, text, muted, gutter, gutterLine, gridLine, now: Color
  private let homework, note, plain: Color

  public func lesson(_ kind: String) -> Color {
    kind == "homework" ? homework : kind == "note" ? note : plain
  }

  public static func of(_ plan: Plan) -> Palette { plan.dark == true ? dark : light }

  private static let light = Palette(
    background: .white, header: accent, warning: color(0xB4530A), text: color(0x333333), muted: color(0x5B6B7A),
    gutter: color(0xECF2F7), gutterLine: color(0xBCD4E5), gridLine: color(0xA0C8E2), now: color(0xE5484D),
    homework: color(0xAAD9FF), note: color(0xB3DAB3), plain: color(0xFFF3D4)
  )
  private static let dark = Palette(
    background: color(0x1A232C), header: color(0x1F4560), warning: color(0xA34A08), text: color(0xE8EDF1), muted: color(0x9AABBA),
    gutter: color(0x212E39), gutterLine: color(0x35495A), gridLine: color(0x2F4658), now: color(0xFF6B6F),
    homework: color(0x1F4F75), note: color(0x2B5A38), plain: color(0x51462F)
  )

  private static func color(_ hex: Int) -> Color {
    Color(red: Double(hex >> 16) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
  }
}
#endif
