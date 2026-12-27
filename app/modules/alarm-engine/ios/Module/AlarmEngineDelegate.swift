import AlarmEngineCore
import ExpoModulesCore
import UserNotifications

/// Things that have to be ready before the app has finished launching.
public class AlarmEngineDelegate: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  /// The last link that was tapped in the widget or a notification. React Native loses it if the app had been started
  /// in the background before, so JavaScript picks it up here.
  nonisolated(unsafe) static var link: String?

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    BackgroundChecks.register()
    return true
  }

  public func application(
    _ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    if ["lesson", "assignment", "skip", "undo"].contains(url.host) { Self.link = url.absoluteString }
    return false
  }

  public func applicationDidEnterBackground(_ application: UIApplication) {
    BackgroundChecks.plan()
  }

  // Without this, iOS hides notifications while the app is open.
  public func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions {
    [.banner, .list, .sound]
  }

  // iOS lets the app run until this returns.
  public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
    let info = response.notification.request.content.userInfo
    if response.actionIdentifier == Engine.buttonAction {
      guard let json = info[Engine.contentInfo] as? String,
        let notification = try? JSONDecoder().decode(AppNotification.self, from: Data(json.utf8)),
        let button = notification.button else { return }
      Engine.showWaiting(notification)
      // If iOS stopped it, the button comes back.
      if await !BackgroundChecks.work(button.work) { Engine.show(notification) }
      await Engine.settled()
    } else if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
      let link = info[Engine.linkInfo] as? String, let url = URL(string: link) {
      Self.link = link
      await MainActor.run { UIApplication.shared.open(url) }
    }
  }
}
