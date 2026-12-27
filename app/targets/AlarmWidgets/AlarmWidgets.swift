import SwiftUI
import WidgetKit

@main
struct AlarmWidgets: WidgetBundle {
  var body: some Widget {
    ScheduleWidget()
    SkipWidget()
    SnoozeActivity()
    DeadlineActivity()
  }
}
