import ActivityKit
import AlarmEngineCore
import SwiftUI
import WidgetKit

/// Counts down to the deadline of an assignment.
struct DeadlineActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: DeadlineAttributes.self) { context in
      let deadline = context.attributes.deadline
      VStack(alignment: .leading, spacing: 2) {
        Text(deadline.title).font(.headline).lineLimit(1)
        remaining(context).font(.largeTitle.bold()).monospacedDigit()
        Text(deadline.text).font(.caption).lineLimit(1)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .foregroundStyle(.white)
      .padding()
      .activityBackgroundTint(Palette.accent)
      .widgetURL(URL(string: deadline.link))
    } dynamicIsland: { context in
      let deadline = context.attributes.deadline
      return DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          VStack {
            Text(deadline.title).font(.headline).lineLimit(1)
            remaining(context).font(.title.bold()).monospacedDigit().multilineTextAlignment(.center)
            Text(deadline.text).font(.caption).lineLimit(1)
          }
        }
      } compactLeading: {
        Image(systemName: "hourglass")
      } compactTrailing: {
        remaining(context).monospacedDigit().frame(maxWidth: 60)
      } minimal: {
        Image(systemName: "hourglass")
      }
      .widgetURL(URL(string: deadline.link))
    }
  }

  @ViewBuilder
  private func remaining(_ context: ActivityViewContext<DeadlineAttributes>) -> some View {
    let end = Dates.date(context.attributes.deadline.deadline)
    if context.isStale || end <= .now {
      Text(Store.read().texts.deadlinePassed)
    } else {
      Text(timerInterval: Date.now...end, countsDown: true)
    }
  }
}
