import ExpoModulesCore
import UserNotifications

/// Things that have to be ready before the app has finished launching.
public class AlarmEngineDelegate: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  /// The last lesson that was tapped in the widget. React Native loses it if the app had been started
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
    if url.host == "lesson" { Self.link = url.absoluteString }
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
}
