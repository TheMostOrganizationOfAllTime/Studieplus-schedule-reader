#if canImport(ActivityKit) && os(iOS)
import ActivityKit
import Foundation

/// The timer on the lock screen that counts down to a deadline.
public struct DeadlineAttributes: ActivityAttributes {
  /// Nothing changes while it is visible.
  public struct ContentState: Codable, Hashable, Sendable {}
  public var deadline: Deadline
}

/// Notifications on an iPhone can't count, but Live Activities can, for up to eight hours.
/// Only an app that is open can ask for one, so that is done in advance.
enum Countdowns {
  static func update() async {
    let now = Dates.now()
    let state = Store.read()
    let active = Set(state.activeDeadlines(now).map(\.key))
    for activity in Activity<DeadlineAttributes>.activities where !active.contains(activity.attributes.deadline.key) {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    for (deadline, start) in state.countdownsToRequest(now) {
      do {
        try request(deadline, start: start > now ? start : nil)
        Store.change { $0.countdownRequested(deadline.key, now: now) }
      } catch {
        // Normal for a check in the background. The next time the app is opened it works.
        NSLog("AlarmEngine: no countdown for now: %@", "\(error)")
        return
      }
    }
  }

  private static func request(_ deadline: Deadline, start: Double?) throws {
    let attributes = DeadlineAttributes(deadline: deadline)
    let content = ActivityContent(state: DeadlineAttributes.ContentState(), staleDate: Dates.date(deadline.deadline))
    if let start {
      let alert = AlertConfiguration(
        title: LocalizedStringResource(stringLiteral: deadline.title),
        body: LocalizedStringResource(stringLiteral: deadline.text),
        sound: .default
      )
      _ = try Activity.request(
        attributes: attributes, content: content, pushType: nil, style: .standard, alertConfiguration: alert,
        start: Dates.date(start)
      )
    } else {
      _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
    }
  }
}
#endif
