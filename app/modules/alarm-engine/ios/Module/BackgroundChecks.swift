import AlarmEngineCore
import BackgroundTasks
import Expo
import React
import UIKit

/// Fetches the schedule while the app isn't open. iOS decides when, and whether it happens at all, so there are
/// two requests: a short one that is granted often, and a long one that iOS likes to run at night.
/// Each run shows the "ScheduleCheck" component from index.ts, without a screen.
enum BackgroundChecks {
  private static let refresh = "com.themostorganizationofalltime.studiealarm.refresh"
  private static let night = "com.themostorganizationofalltime.studiealarm.night"
  private static let nightHours = 5.0

  /// Only one at a time: JavaScript doesn't say which one it has finished.
  @MainActor private static var running: (view: UIView, done: (Bool) -> Void)?

  static func register() {
    for (id, short) in [(refresh, true), (night, false)] {
      BGTaskScheduler.shared.register(forTaskWithIdentifier: id, using: .main) { task in
        MainActor.assumeIsolated { run(task, short: short) }
      }
    }
  }

  /// Replaces the requests from before.
  static func plan() {
    let state = Store.read()
    let now = Dates.now()
    if let at = state.nextCheck(now) {
      let request = BGAppRefreshTaskRequest(identifier: refresh)
      request.earliestBeginDate = Dates.date(at)
      submit(request)
    }
    if let wake = state.wakesToRing(now).first {
      let request = BGProcessingTaskRequest(identifier: night)
      request.requiresNetworkConnectivity = true
      request.earliestBeginDate = Dates.date(max(now, wake.at - nightHours * 3_600_000))
      submit(request)
    }
  }

  private static func submit(_ request: BGTaskRequest) {
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      NSLog("AlarmEngine: iOS refused a background check: %@", "\(error)")
    }
  }

  @MainActor
  private static func run(_ task: BGTask, short: Bool) {
    plan() // first, so that a check that goes wrong isn't the last one
    guard running == nil, let view = check([
      "reason": Store.read().checkReason(Dates.now()), "short": short,
    ]) else { return task.setTaskCompleted(success: false) }
    running = (view, { success in
      plan()
      task.setTaskCompleted(success: success)
    })
    task.expirationHandler = {
      DispatchQueue.main.async { end(success: false) }
    }
  }

  /// Does what the button of a notification is for. Returns false if iOS didn't give it enough time.
  @MainActor
  static func work(_ work: String) async -> Bool {
    let app = UIApplication.shared
    let extraTime = app.beginBackgroundTask { MainActor.assumeIsolated { end(success: false) } }
    defer { app.endBackgroundTask(extraTime) }
    while running != nil { try? await Task.sleep(for: .milliseconds(200)) }
    return await withCheckedContinuation { result in
      guard let view = check(["reason": "button", "work": work]) else { return result.resume(returning: false) }
      running = (view, { result.resume(returning: $0) })
    }
  }

  @MainActor
  private static func check(_ properties: [String: Any]) -> UIView? {
    let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider
    let view = provider?.reactNativeFactory?.rootViewFactory.view(
      withModuleName: "ScheduleCheck",
      initialProperties: properties
    )
    // The login only clicks what is visible, so the page needs a size.
    view?.frame = CGRect(x: 0, y: 0, width: 360, height: 640)
    return view
  }

  /// Called by JavaScript when the check is done.
  static func finish() {
    Task { @MainActor in
      await Engine.settled()
      end(success: true)
    }
  }

  @MainActor
  private static func end(success: Bool) {
    guard let done = running?.done else { return }
    running = nil
    done(success)
  }
}
