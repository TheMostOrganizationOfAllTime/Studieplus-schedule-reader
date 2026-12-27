import AlarmEngineCore
import SwiftUI
import WidgetKit

/// A button on the home screen: coming tomorrow, or not.
struct SkipWidget: Widget {
  var body: some WidgetConfiguration {
    let texts = Store.read().texts
    return StaticConfiguration(kind: "SkipWidget", provider: StateProvider()) { SkipView(entry: $0) }
      .configurationDisplayName(texts.skip)
      .description(texts.skipDescription)
      .supportedFamilies([.systemSmall])
      .contentMarginsDisabled()
  }
}

struct SkipView: View {
  let entry: StateEntry

  var body: some View {
    let texts = entry.state.texts
    let colors = Palette.of(entry.state.plan)
    let skipped = entry.state.activeSkip(entry.now)
    let next = entry.state.nextWake(entry.now)
    let link = entry.state.skipLink(entry.now)
    let content = VStack(alignment: .leading, spacing: 4) {
      Image(systemName: skipped != nil ? "bell.slash.fill" : "alarm.fill").font(.system(size: 30))
      Spacer(minLength: 0)
      Text(title(skipped, next, texts)).font(.system(size: 17, weight: .bold)).minimumScaleFactor(0.7)
      Text(skipped != nil ? texts.tapToUndo : next.map { texts.alarmAt(Dates.hhmm($0.at)) } ?? "")
        .font(.system(size: 14))
    }
    .foregroundStyle(.white)
    .padding(16)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .contentShape(Rectangle())
    Group {
      if let link {
        content.widgetURL(link)
      } else {
        Button(intent: ToggleSkipIntent()) { content }.buttonStyle(.plain)
      }
    }
    .containerBackground(skipped != nil ? colors.warning : colors.header, for: .widget)
  }

  private func title(_ skipped: String?, _ next: Wake?, _ texts: Texts) -> String {
    if let skipped { return texts.notComing(Dates.relative(skipped, entry.now, texts)) }
    return next.map { texts.coming(Dates.relative($0.date, entry.now, texts)) } ?? texts.noAlarm
  }
}
