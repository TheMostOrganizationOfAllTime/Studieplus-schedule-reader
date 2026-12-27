import AlarmEngineCore
import AppIntents

// These are part of both the app and its widgets. iOS runs a LiveActivityIntent in the app, also when it is
// closed, and only the app can change its alarms.

/// The "Not coming" button on the home screen.
struct ToggleSkipIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Not coming tomorrow"
  static let description = IntentDescription("Turns the alarm for the next school day off, or on again.")

  func perform() async throws -> some IntentResult {
    Engine.setSkipping(nil)
    await Engine.settled()
    return .result()
  }
}

/// Turns off an alarm that is snoozed.
struct TurnOffIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Turn off the snoozed alarm"
  static let isDiscoverable = false

  @Parameter(title: "Alarm") var alarm: String

  init() {}
  init(_ id: UUID) { alarm = id.uuidString }

  func perform() async throws -> some IntentResult {
    if let id = UUID(uuidString: alarm) { Engine.turnOff(id) }
    return .result()
  }
}
