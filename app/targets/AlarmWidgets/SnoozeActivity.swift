import ActivityKit
import AlarmEngineCore
import AlarmKit
import SwiftUI
import WidgetKit

/// Shows when a snoozed alarm rings again, with a button for those who got up in the meantime.
/// The ringing itself is drawn by iOS.
struct SnoozeActivity: Widget {
  private var texts: Texts { Store.read().texts }

  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AlarmAttributes<WakeMetadata>.self) { context in
      HStack {
        VStack(alignment: .leading, spacing: 2) {
          Text(texts.snoozed).font(.headline)
          remaining(context.state).font(.title2.bold()).monospacedDigit()
          if let wake = context.attributes.metadata {
            Text(texts.firstLesson("\(wake.title), \(wake.text)")).font(.caption).lineLimit(1)
          }
        }
        Spacer()
        turnOff(context.state)
      }
      .foregroundStyle(.white)
      .padding()
      .activityBackgroundTint(Palette.accent)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          VStack(alignment: .leading) {
            Text(texts.snoozed)
            remaining(context.state).font(.title2.bold()).monospacedDigit()
          }
        }
        DynamicIslandExpandedRegion(.trailing) { turnOff(context.state) }
      } compactLeading: {
        Image(systemName: "zzz")
      } compactTrailing: {
        remaining(context.state).monospacedDigit().frame(maxWidth: 44)
      } minimal: {
        Image(systemName: "zzz")
      }
    }
  }

  @ViewBuilder
  private func remaining(_ state: AlarmPresentationState) -> some View {
    if case .countdown(let countdown) = state.mode {
      Text(timerInterval: Date.now...max(Date.now, countdown.fireDate), countsDown: true)
    }
  }

  private func turnOff(_ state: AlarmPresentationState) -> some View {
    Button(texts.turnOff, intent: TurnOffIntent(state.alarmID)).tint(.white)
  }
}
