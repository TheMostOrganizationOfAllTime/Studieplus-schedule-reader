import AlarmEngineCore
import AlarmKit
import ExpoModulesCore
import SwiftUI
import UserNotifications

/// The JavaScript side of the engine, see index.ts for what each function does.
public class AlarmEngineModule: Module {
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("AlarmEngine")
    Events("onStateChange")

    OnCreate {
      let center = NotificationCenter.default
      observers = [
        center.addObserver(forName: Engine.stateChanged, object: nil, queue: nil) { [weak self] _ in
          self?.sendEvent("onStateChange", [:])
        },
        // The user comes back from the settings.
        center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { _ in
          Task { await Permissions.refresh() }
        },
      ]
      Task { await Permissions.refresh() }
    }

    OnDestroy {
      observers.forEach(NotificationCenter.default.removeObserver)
    }

    Function("phoneLanguage") {
      Locale.preferredLanguages.first.flatMap { Locale(identifier: $0).language.languageCode?.identifier } ?? "en"
    }

    Function("setPlan") { (json: String, background: Bool) in
      Engine.setPlan(try Plan.parse(json), background: background)
      BackgroundChecks.plan()
    }

    Function("getState") { () -> [String: Any?] in
      let state = Store.read()
      let now = Dates.now()
      return [
        "skipDate": state.activeSkip(now),
        "nextWake": state.nextWake(now).map {
          ["date": $0.date, "at": $0.at, "day": $0.day, "title": $0.title, "text": $0.text] as [String: Any]
        },
      ]
    }

    Function("setSkipping") { (skip: Bool) in
      Engine.setSkipping(skip)
      BackgroundChecks.plan()
    }

    Function("testAlarm") {
      Task {
        do {
          try await Engine.testAlarm()
        } catch {
          NSLog("AlarmEngine: the test alarm could not be set: %@", "\(error)")
        }
        await Permissions.refresh() // the first alarm makes iOS ask for permission
      }
    }

    AsyncFunction("pickSound") { (current: String?, promise: Promise) in
      guard let screen = self.appContext?.utilities?.currentViewController() else { return promise.resolve(nil) }
      let picker = UIHostingController(
        rootView: SoundPicker(selected: current ?? SoundPicker.standard, texts: Store.read().texts) { sound in
          screen.dismiss(animated: true)
          promise.resolve(sound.map { ["uri": $0.uri, "title": $0.title] })
        }
      )
      picker.isModalInPresentation = true // so that it always ends with one of its buttons
      screen.present(picker, animated: true)
    }.runOnQueue(.main)

    Function("getReadiness") { Permissions.current }

    Function("openSettings") { (page: String) in
      Task { await Permissions.ask(for: page) }
    }

    // iOS doesn't let apps add widgets. The settings explain how to do it instead.
    Function("addWidget") { (_: String) in false }

    Function("notifyProblem") { (title: String, text: String, loud: Bool) in
      Task { await Engine.notifyProblem(title, text, loud: loud) }
    }

    Function("notify") { (json: String) in
      Engine.show(try JSONDecoder().decode(AppNotification.self, from: Data(json.utf8)))
    }

    Function("removeNotification") { (id: String) in Engine.remove(id) }

    Function("finishCheck") { BackgroundChecks.finish() }

    Function("takeLink") { () -> String? in
      defer { AlarmEngineDelegate.link = nil }
      return AlarmEngineDelegate.link
    }
  }
}

/// What the user allows. iOS only answers later, so the last answers are kept for JavaScript to read.
enum Permissions {
  private(set) nonisolated(unsafe) static var current = [
    "exactAlarms": true, "fullScreen": true, "background": true, "notifications": true,
  ]

  @MainActor
  static func refresh() async {
    let notifications = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    let new = [
      "exactAlarms": AlarmManager.shared.authorizationState == .authorized,
      "fullScreen": true,
      "background": UIApplication.shared.backgroundRefreshStatus == .available,
      "notifications": notifications == .authorized || notifications == .provisional,
    ]
    guard new != current else { return }
    let mayRingNow = new["exactAlarms"] == true && current["exactAlarms"] == false
    current = new
    // Alarms that were refused before can be set now.
    if mayRingNow { Engine.apply() } else { NotificationCenter.default.post(name: Engine.stateChanged, object: nil) }
  }

  /// iOS asks only once. After that the settings are the only way.
  @MainActor
  static func ask(for page: String) async {
    let center = UNUserNotificationCenter.current()
    if page == "exactAlarms", AlarmManager.shared.authorizationState == .notDetermined {
      _ = try? await AlarmManager.shared.requestAuthorization()
    } else if page == "notifications", await center.notificationSettings().authorizationStatus == .notDetermined {
      _ = try? await center.requestAuthorization(options: [.alert, .sound])
    } else if let url = URL(string: UIApplication.openSettingsURLString) {
      await UIApplication.shared.open(url)
    }
    await refresh()
  }
}
