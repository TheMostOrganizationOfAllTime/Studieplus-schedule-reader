import XCTest
@testable import AlarmEngineCore

/// The same promises as EngineTest.kt keeps on Android.
final class EngineStateTests: XCTestCase {
  private let hour = 3_600_000.0
  private let monday = "2026-12-07"
  private let tuesday = "2026-12-08"

  private func at(_ date: String, _ hours: Double) -> Double { Dates.startOf(date) + hours * hour }

  private func lesson(_ date: String, _ from: Double, _ to: Double, ignored: String? = nil) -> PlanLesson {
    PlanLesson(
      key: "\(date)T|1", start: at(date, from), end: at(date, to), time: "", title: "Dansk A", teachers: "", rooms: "",
      kind: "plain", ignored: ignored, lane: 0, lanes: 1
    )
  }

  private func wake(_ date: String, _ hours: Double) -> Wake {
    Wake(date: date, at: at(date, hours), lessonStart: at(date, hours + 1), day: "", title: "Dansk A", text: "")
  }

  private func state(_ wakes: [Wake], checks: [Check] = []) -> EngineState {
    var s = EngineState()
    s.plan = Plan.empty
    s.plan.wakes = wakes
    s.plan.checks = checks
    s.plan.days = [monday, tuesday].map { PlanDay(date: $0, known: true, lessons: [lesson($0, 8, 9.5), lesson($0, 10, 12)]) }
    return s
  }

  private func hand(_ s: inout EngineState, _ w: Wake) {
    s.scheduled[w.date] = ScheduledAlarm(id: UUID(), at: w.at, signature: "")
  }

  func testReadsWhatJavaScriptSends() throws {
    let plan = try Plan.parse(#"""
      {"wakes":[{"date":"2026-12-07","at":1765087200000,"lessonStart":1765090800000,"day":"Mon 7 Dec","title":"Dansk A","text":"08:15"}],
       "homework":[],"checks":[{"at":1,"reason":"routine","date":null}],
       "days":[{"date":"2026-12-07","label":"Mon 7 Dec","known":true,"lessons":[{"key":"k","start":1,"end":2,"time":"","title":"","teachers":"","rooms":"","kind":"note","ignored":null,"cluster":0,"lane":0,"lanes":1}]}],
       "alarm":{"sound":null,"vibrate":true,"fadeIn":30,"snooze":9,"ringFor":10,"volume":null},
       "channels":{"homework":{"enabled":true,"silent":true,"target":"next","whenNone":false}}}
      """#)
    XCTAssertEqual(plan.wakes.first?.title, "Dansk A")
    XCTAssertFalse(plan.days[0].lessons[0].isIgnored)
    XCTAssertEqual(plan.alarm.snooze, 9)
  }

  func testSpeaksTheChosenLanguage() throws {
    var s = state([])
    XCTAssertEqual(Dates.label(monday, s.texts), "Mon 7 Dec")
    s.plan.language = "da"
    XCTAssertEqual(Dates.label(monday, s.texts), "man. 7. dec.")
    XCTAssertEqual(Dates.relative(tuesday, at(monday, 20), s.texts), "i morgen")
    XCTAssertEqual(Set(Texts.of("da").sounds.keys), Set(Texts.of("en").sounds.keys))
    // The state from before an update has no language, and has to stay readable.
    s.plan.language = nil
    let saved = try JSONEncoder().encode(s)
    XCTAssertFalse(String(decoding: saved, as: UTF8.self).contains("language"))
    XCTAssertEqual(try JSONDecoder().decode(EngineState.self, from: saved).texts.snooze, "Snooze")
  }

  func testReadsTheDarkMode() throws {
    let json = { (dark: String) in #"{\#(dark)"wakes":[],"homework":[],"checks":[],"days":[],"alarm":{"sound":null,"snooze":9},"channels":{}}"# }
    XCTAssertEqual(try Plan.parse(json(#""dark":true,"#)).dark, true)
    XCTAssertNil(try Plan.parse(json("")).dark, "from before there was one")
  }

  func testSkippingLastsUntilTheAlarmWouldHaveRung() {
    var s = state([wake(monday, 7), wake(tuesday, 7)])
    s.setSkipping(true, now: at(monday, 6))
    XCTAssertEqual(s.skipDate, monday)
    XCTAssertEqual(s.wakesToRing(at(monday, 6)).map(\.date), [tuesday])
    XCTAssertNil(s.activeSkip(at(monday, 7)))
    XCTAssertEqual(s.nextWake(at(monday, 7))?.date, tuesday)
    s.settle(at(monday, 7.1))
    XCTAssertEqual(s.handledDate, monday)
    // A later change of that day can't ring anymore.
    s.plan.wakes[0] = wake(monday, 9)
    XCTAssertEqual(s.wakesToRing(at(monday, 7.2)).map(\.date), [tuesday])
  }

  func testUndoingASkip() {
    var s = state([wake(monday, 7)])
    s.setSkipping(true, now: at(monday, 6))
    s.setSkipping(false, now: at(monday, 6))
    XCTAssertEqual(s.wakesToRing(at(monday, 6)).count, 1)
  }

  func testSkippingWithoutAnAlarmIsAboutTomorrow() {
    var s = state([])
    s.setSkipping(true, now: at(monday, 20))
    XCTAssertEqual(s.skipDate, tuesday)
    XCTAssertEqual(s.activeSkip(at(tuesday, 23)), tuesday)
    XCTAssertNil(s.activeSkip(at("2026-12-09", 0)))
  }

  func testTheWidgetOpensTheAppForAReason() {
    var s = state([wake(tuesday, 7)])
    let now = at(monday, 20)
    XCTAssertNil(s.skipLink(now))
    s.plan.absence = Absence(ask: true, registered: nil)
    XCTAssertEqual(s.skipLink(now)?.absoluteString, "studiealarm://skip?date=2026-12-08")
    XCTAssertEqual(s.skipLink(at(tuesday, 8))?.absoluteString, "studiealarm://skip?date=2026-12-09")
    s.setSkipping(true, now: now)
    XCTAssertNil(s.skipLink(now), "without a reason in Studie+ only the alarm has to be turned on again")
    s.plan.absence = Absence(ask: false, registered: tuesday)
    XCTAssertEqual(s.skipLink(now)?.absoluteString, "studiealarm://undo?date=2026-12-08")
  }

  func testADayNeverRingsTwice() {
    var s = state([wake(monday, 7)])
    hand(&s, s.plan.wakes[0])
    var later = s.plan
    later.wakes = [wake(monday, 9)]
    XCTAssertNil(s.replace(later, background: true, now: at(monday, 7.5)))
    XCTAssertEqual(s.handledDate, monday)
    XCTAssertTrue(s.wakesToRing(at(monday, 7.5)).isEmpty)
  }

  func testAnEarlierLessonFoundTooLateRingsRightAway() {
    var s = state([wake(monday, 9)])
    hand(&s, s.plan.wakes[0])
    var earlier = s.plan
    earlier.wakes = [wake(monday, 7)]
    var awake = s
    XCTAssertNil(awake.replace(earlier, background: false, now: at(monday, 7.5)))
    XCTAssertEqual(s.replace(earlier, background: true, now: at(monday, 7.5))?.date, monday)
    XCTAssertNil(s.replace(earlier, background: true, now: at(monday, 7.6)))
  }

  func testChecksAreAskedForEarlyAndNotForSkippedDays() {
    let checks = [
      Check(at: at(tuesday, 6), reason: "wake", date: tuesday), Check(at: at(tuesday, 16), reason: "routine", date: nil),
    ]
    var s = state([wake(tuesday, 7)], checks: checks)
    XCTAssertEqual(s.nextCheck(at(monday, 20)), at(tuesday, 4))
    XCTAssertEqual(s.nextCheck(at(tuesday, 4.5)), at(tuesday, 6))
    XCTAssertEqual(s.checkReason(at(monday, 20)), "routine")
    XCTAssertEqual(s.checkReason(at(tuesday, 4.5)), "wake")
    s.setSkipping(true, now: at(monday, 20))
    XCTAssertEqual(s.nextCheck(at(monday, 20)), at(tuesday, 16))
    s.plan.checks.insert(Check(at: at(tuesday, 14), reason: "assignments", date: nil), at: 1)
    XCTAssertEqual(s.checkReason(at(tuesday, 15)), "assignments")
    XCTAssertEqual(s.checkReason(at(tuesday, 17)), "routine")
  }

  func testTheWidgetFollowsTheDay() {
    var s = state([])
    XCTAssertEqual(s.shownDate(at(monday, 11)), monday)
    XCTAssertEqual(s.shownDate(at(monday, 12)), tuesday)
    s.moveWidget(by: 1, now: at(monday, 11))
    XCTAssertEqual(s.shownDate(at(monday, 11.5)), tuesday)
    s.moveWidget(by: 1, now: at(monday, 11.5))
    XCTAssertEqual(s.shownDate(at(monday, 11.6)), "2026-12-09")
    XCTAssertEqual(s.shownDate(at(monday, 12)), tuesday, "back to its own day after the last lesson")
    s.moveWidget(by: 0, now: at(monday, 11.6))
    XCTAssertEqual(s.shownDate(at(monday, 11.6)), monday)
  }

  func testIgnoredLessonsDontDecideTheDay() {
    var s = state([])
    s.plan.days = [
      PlanDay(date: monday, known: true, lessons: [lesson(monday, 8, 12, ignored: "skip")]),
      PlanDay(date: tuesday, known: true, lessons: [lesson(tuesday, 8, 12)]),
    ]
    XCTAssertEqual(s.defaultDate(at(monday, 7)), tuesday)
  }

  func testMomentsAreInOrderAndStartNow() {
    let s = state([wake(monday, 7), wake(tuesday, 7)])
    let now = at(monday, 6)
    let moments = s.widgetMoments(now)
    XCTAssertEqual(moments.first, now)
    XCTAssertEqual(moments, moments.sorted())
    XCTAssertTrue(moments.contains(at(monday, 7)) && moments.contains(at(tuesday, 0)))
  }

  private func deadline(_ from: Double, _ due: Double) -> Deadline {
    Deadline(key: "1@\(Int(due))", from: from, deadline: due, title: "Essay", text: "", link: "")
  }

  func testAnnouncesEachDeadlineOnce() {
    var s = state([])
    let due = at(tuesday, 22)
    s.plan.deadlines = [deadline(at(monday, 20), due)]
    XCTAssertEqual(s.announcements(at(monday, 12)).map(\.at), [at(monday, 20)])
    // Still waiting, so it has to be planned again with everything else.
    XCTAssertEqual(s.announcements(at(monday, 13)).map(\.at), [at(monday, 20)])
    // iOS has shown it in the meantime.
    XCTAssertTrue(s.announcements(at(monday, 21)).isEmpty)
    // A deadline that is moved, or found late, is news.
    s.plan.deadlines = [deadline(at(monday, 20), due + hour)]
    XCTAssertEqual(s.announcements(at(monday, 21)).map(\.at), [nil])
    XCTAssertTrue(s.announcements(at(monday, 22)).isEmpty)
    XCTAssertTrue(s.activeDeadlines(due + hour).isEmpty)
  }

  func testCountsDownForTheLastEightHours() {
    var s = state([])
    let due = at(tuesday, 22)
    s.plan.deadlines = [deadline(at(monday, 20), due), deadline(at(tuesday, 20), due)]
    s.plan.deadlines?[1].key = "2"
    XCTAssertEqual(s.countdownsToRequest(at(monday, 12)).map(\.start), [due - 8 * hour, at(tuesday, 20)])
    s.countdownRequested("2", now: at(monday, 12))
    XCTAssertEqual(s.countdownsToRequest(at(monday, 13)).map(\.start), [due - 8 * hour])
  }

  func testReadsTheStateFromBeforeAssignments() throws {
    let saved = try JSONEncoder().encode(state([wake(monday, 7)]))
    XCTAssertFalse(String(decoding: saved, as: UTF8.self).contains("deadlines"))
    let read = try JSONDecoder().decode(EngineState.self, from: saved)
    XCTAssertTrue(read.activeDeadlines(0).isEmpty)
    XCTAssertNil(read.skipLink(0))
    XCTAssertEqual(read.plan.wakes.count, 1)
  }
}
