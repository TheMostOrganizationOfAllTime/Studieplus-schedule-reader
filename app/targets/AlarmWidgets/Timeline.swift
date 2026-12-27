import AlarmEngineCore
import WidgetKit

struct StateEntry: TimelineEntry {
  let state: EngineState
  let now: Double
  var date: Date { Dates.date(now) }
}

/// Both widgets show the same state, drawn in advance for every moment at which it looks different.
struct StateProvider: TimelineProvider {
  func placeholder(in context: Context) -> StateEntry { StateEntry(state: EngineState(), now: Dates.now()) }

  func getSnapshot(in context: Context, completion: @escaping (StateEntry) -> Void) {
    completion(StateEntry(state: Store.read(), now: Dates.now()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<StateEntry>) -> Void) {
    let state = Store.read()
    completion(Timeline(entries: state.widgetMoments(Dates.now()).map { StateEntry(state: state, now: $0) }, policy: .atEnd))
  }
}
