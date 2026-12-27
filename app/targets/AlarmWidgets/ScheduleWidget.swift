import AlarmEngineCore
import AppIntents
import SwiftUI
import WidgetKit

/// Changes the day in the schedule widget. It only touches the widget, so it doesn't have to run in the app.
struct MoveDayIntent: AppIntent {
  static let title: LocalizedStringResource = "Change day"
  static let isDiscoverable = false

  @Parameter(title: "Days") var by: Int

  init() {}
  init(by: Int) { self.by = by }

  func perform() async throws -> some IntentResult {
    Store.change { $0.moveWidget(by: by, now: Dates.now()) }
    return .result()
  }
}

/// One day of the schedule, drawn like the one in the app. Widgets on iOS can't scroll or be swiped,
/// so the whole day is made to fit, and arrows change the day.
struct ScheduleWidget: Widget {
  var body: some WidgetConfiguration {
    let texts = Store.read().texts
    return StaticConfiguration(kind: "ScheduleWidget", provider: StateProvider()) { ScheduleView(entry: $0) }
      .configurationDisplayName(texts.schedule)
      .description(texts.scheduleDescription)
      .supportedFamilies([.systemLarge, .systemMedium])
      .contentMarginsDisabled()
  }
}

struct ScheduleView: View {
  let entry: StateEntry
  @Environment(\.widgetFamily) private var family
  private var colors: Palette { .of(entry.state.plan) }

  var body: some View {
    let date = entry.state.shownDate(entry.now)
    let day = entry.state.plan.days.first { $0.date == date }
    let notComing = entry.state.activeSkip(entry.now) == date
    VStack(spacing: 0) {
      header(date, notComing)
      if let day, !day.lessons.isEmpty {
        DayView(lessons: visible(day.lessons), notComing: notComing, now: entry.now, colors: colors)
      } else {
        Text(day?.known == true ? entry.state.texts.noLessons : entry.state.texts.unknownDay)
          .font(.system(size: 14))
          .foregroundStyle(colors.muted)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .containerBackground(colors.background, for: .widget)
  }

  private func header(_ date: String, _ notComing: Bool) -> some View {
    let texts = entry.state.texts
    let label = Dates.label(date, texts)
    return HStack(spacing: 0) {
      arrow("chevron.left", texts.previousDay, -1)
      Button(intent: MoveDayIntent(by: 0)) {
        Text(notComing ? texts.dayNotComing(label) : label)
          .font(.system(size: 15, weight: .bold))
          .lineLimit(1)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .contentShape(Rectangle())
      }
      arrow("chevron.right", texts.nextDay, 1)
    }
    .buttonStyle(.plain)
    .foregroundStyle(.white)
    .frame(height: family == .systemMedium ? 32 : 42)
    .background(notComing ? colors.warning : colors.header)
  }

  private func arrow(_ icon: String, _ label: String, _ by: Int) -> some View {
    Button(intent: MoveDayIntent(by: by)) {
      Image(systemName: icon)
        .font(.system(size: 16, weight: .semibold))
        .frame(width: 56)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
    }
    .accessibilityLabel(label)
  }

  /// The small widget has no room for lessons that are over, as long as there are others.
  private func visible(_ lessons: [PlanLesson]) -> [PlanLesson] {
    guard family == .systemMedium else { return lessons }
    let left = lessons.filter { $0.end > entry.now }
    return left.isEmpty ? lessons : left
  }
}

/// Hours down the side and the lessons next to them.
private struct DayView: View {
  let lessons: [PlanLesson]
  let notComing: Bool
  let now: Double
  let colors: Palette

  private static let hour = 3_600_000.0
  private static let gutter = 40.0

  var body: some View {
    let first = lessons.map(\.start).min() ?? 0
    let end = lessons.map(\.end).max() ?? 0
    // Counted from the full hour before the first lesson. Not from midnight, because of summer time.
    let start = first - Double(Calendar.current.component(.minute, from: Dates.date(first))) * 60_000
    let hours = max(1, Int(((end - start) / Self.hour).rounded(.up)))
    GeometryReader { area in
      let scale = area.size.height / (Double(hours) * Self.hour)
      let width = area.size.width - Self.gutter
      ZStack(alignment: .topLeading) {
        ForEach(0..<hours, id: \.self) { i in
          hourRow(start + Double(i) * Self.hour, height: Self.hour * scale)
            .offset(y: Double(i) * Self.hour * scale)
        }
        if now > start && now < end {
          colors.now.frame(width: width, height: 2).offset(x: Self.gutter, y: (now - start) * scale)
        }
        ForEach(Array(lessons.enumerated()), id: \.offset) { _, lesson in
          let lane = width / Double(max(1, lesson.lanes))
          LessonView(lesson: lesson, off: lesson.isIgnored || notComing, height: (lesson.end - lesson.start) * scale - 2, colors: colors)
            .frame(width: lane - 2, height: max(12, (lesson.end - lesson.start) * scale - 2))
            .offset(x: Self.gutter + lane * Double(lesson.lane) + 1, y: (lesson.start - start) * scale + 1)
        }
      }
    }
  }

  private func hourRow(_ time: Double, height: Double) -> some View {
    HStack(spacing: 0) {
      Text(height >= 12 ? Dates.hhmm(time) : "")
        .font(.system(size: 10))
        .foregroundStyle(colors.muted)
        .padding(.trailing, 4)
        .padding(.top, 1)
        .frame(width: Self.gutter, height: height, alignment: .topTrailing)
        .background(colors.gutter)
        .overlay(alignment: .top) { colors.gutterLine.frame(height: 1) }
      Color.clear.overlay(alignment: .top) { colors.gridLine.frame(height: 1) }
    }
    .frame(height: height)
  }
}

private struct LessonView: View {
  let lesson: PlanLesson
  let off: Bool
  let height: Double
  let colors: Palette

  var body: some View {
    Link(destination: link) {
      VStack(alignment: .leading, spacing: 1) {
        if height >= 46 {
          Text(lesson.time).font(.system(size: 10, weight: .bold))
          title
          HStack(spacing: 6) {
            Text(lesson.teachers).frame(maxWidth: .infinity, alignment: .leading)
            Text(lesson.rooms)
          }
          .font(.system(size: 11))
        } else if height >= 28 {
          title
          Text("\(lesson.time)  \(lesson.rooms)").font(.system(size: 10))
        } else {
          HStack(spacing: 6) {
            title
            Spacer(minLength: 0)
            Text(lesson.rooms).font(.system(size: 10))
          }
        }
      }
      .lineLimit(1)
      .foregroundStyle(colors.text)
      .padding(.horizontal, 6)
      .padding(.vertical, height >= 28 ? 2 : 0)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: height >= 28 ? .topLeading : .leading)
      .background(colors.lesson(lesson.kind), in: RoundedRectangle(cornerRadius: 3))
      .clipped()
      .overlay {
        if off {
          RoundedRectangle(cornerRadius: 3).strokeBorder(colors.text, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        }
      }
      .opacity(off ? 0.45 : 1)
    }
  }

  private var title: some View {
    Text(lesson.title).font(.system(size: height >= 18 ? 13 : 10, weight: .bold)).strikethrough(off)
  }

  private var link: URL {
    var url = URLComponents()
    url.scheme = "studiealarm"
    url.host = "lesson"
    let key = lesson.key.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
    url.percentEncodedQuery = "key=\(key)"
    return url.url!
  }
}
