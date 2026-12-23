import AlarmEngineCore
import SwiftUI
import WidgetKit

/// A button on the home screen: coming tomorrow, or not.
struct SkipWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SkipWidget", provider: StateProvider()) { SkipView(entry: $0) }
      .configurationDisplayName("Not coming tomorrow")
      .description("Tap to turn off the alarm for the next school day, for example when you're sick. Tap again to undo. It turns itself back on.")
      .supportedFamilies([.systemSmall])
      .contentMarginsDisabled()
  }
}

struct SkipView: View {
  let entry: StateEntry

  var body: some View {
    let skipped = entry.state.activeSkip(entry.now)
    let next = entry.state.nextWake(entry.now)
    Button(intent: ToggleSkipIntent()) {
      VStack(alignment: .leading, spacing: 4) {
        Image(systemName: skipped != nil ? "bell.slash.fill" : "alarm.fill").font(.system(size: 30))
        Spacer(minLength: 0)
        Text(title(skipped, next)).font(.system(size: 17, weight: .bold)).minimumScaleFactor(0.7)
        Text(skipped != nil ? "Tap to undo" : next.map { "Alarm \(Dates.hhmm($0.at))" } ?? "")
          .font(.system(size: 14))
      }
      .foregroundStyle(.white)
      .padding(16)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .containerBackground(skipped != nil ? Palette.warning : Palette.accent, for: .widget)
  }

  private func title(_ skipped: String?, _ next: Wake?) -> String {
    if let skipped { return "Not coming \(Dates.relative(skipped, entry.now))" }
    return next.map { "Coming \(Dates.relative($0.date, entry.now))" } ?? "No alarm planned"
  }
}
