import Foundation

/// The one copy of the state, shared by the app and its widgets.
public enum Store {
  private static let key = "state"
  private static let lock = NSLock()
  private static let defaults = UserDefaults(suiteName: appGroup) ?? .standard

  public static func read() -> EngineState {
    guard let data = defaults.data(forKey: key) else { return EngineState() }
    return (try? JSONDecoder().decode(EngineState.self, from: data)) ?? EngineState()
  }

  @discardableResult
  public static func change<T>(_ body: (inout EngineState) -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    var state = read()
    let result = body(&state)
    if let data = try? JSONEncoder().encode(state) { defaults.set(data, forKey: key) }
    return result
  }

  /// Tools that install the app with someone's own Apple ID rename its group, so ask iOS what it is called now.
  private static let appGroup: String = {
    let standard = "group.com.themostorganizationofalltime.studiealarm"
    guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let data = try? Data(contentsOf: url),
      let start = data.range(of: Data("<?xml".utf8)),
      let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
      let plist = try? PropertyListSerialization.propertyList(
        from: data[start.lowerBound..<end.upperBound], format: nil
      ) as? [String: Any],
      let entitlements = plist["Entitlements"] as? [String: Any],
      let groups = entitlements["com.apple.security.application-groups"] as? [String]
    else { return standard }
    return groups.first { $0.hasPrefix(standard) } ?? groups.first ?? standard
  }()
}
