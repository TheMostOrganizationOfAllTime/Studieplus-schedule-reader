package expo.modules.alarmengine

import android.app.Activity
import android.app.ActivityManager
import android.app.AlarmManager
import android.app.Application
import android.app.DownloadManager
import android.app.NotificationManager
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageInstaller
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Chronometer
import android.widget.FrameLayout
import android.widget.ListView
import android.widget.RemoteViews
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.util.Calendar

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 34, 35], qualifiers = "w400dp-h800dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EngineTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val store = Store(app)

  private fun time(day: Int, hour: Int, minute: Int = 0): Long = Calendar.getInstance().apply {
    clear()
    set(2026, Calendar.DECEMBER, day, hour, minute)
  }.timeInMillis

  private fun setNow(at: Long) {
    Clock.now = { at }
  }

  private fun wake(day: Int, at: Long, start: Long) =
    """{"date":"2026-12-${"%02d".format(day)}","at":$at,"lessonStart":$start,"day":"Day $day","title":"Biologi B","text":"08:15 · D2221"}"""

  private fun lesson(start: Long, end: Long, title: String, kind: String, ignored: String = "null", place: String = "\"cluster\":0,\"lane\":0,\"lanes\":1") =
    """{"key":"2026-12-09T08:15|$title","start":$start,"end":$end,"time":"${Dates.hhmm(start)}-${Dates.hhmm(end)}","title":"$title",
      "teachers":"abc","rooms":"D2221","kind":"$kind","ignored":$ignored,$place}"""

  private fun plan(wakes: String = "", homework: String = "", checks: String = "", days: String = "", alarm: String = "{}", language: String = "en", deadlines: String = "", absence: String = "{}", dark: Boolean = false) =
    """{"language":"$language","dark":$dark,"wakes":[$wakes],"homework":[$homework],"checks":[$checks],"days":[$days],"alarm":$alarm,"absence":$absence,"deadlines":[$deadlines],
      "channels":{"homework":{"enabled":true,"silent":true},"morning":{"enabled":true,"silent":true},"problems":{"enabled":false},
      "deadlines":{"enabled":true,"silent":false},"invitations":{"enabled":true,"silent":true}}}"""

  private val twoDays get() = wake(9, time(9, 7), time(9, 8, 15)) + "," + wake(10, time(10, 7), time(10, 8, 15))

  private fun load(json: String) {
    store.savePlan(json)
    Scheduler.stateChanged(app)
  }

  private fun nextClock() = (app.getSystemService(Context.ALARM_SERVICE) as AlarmManager).nextAlarmClock?.triggerTime

  private fun fire(action: String, at: Long = Clock.now(), reason: String? = null) =
    EngineReceiver().onReceive(app, Intent(action).putExtra("time", at).putExtra("reason", reason))

  private fun startedService(): Intent? = shadowOf(app).nextStartedService

  private fun notification(tag: String) =
    shadowOf(app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).getNotification(tag, 0)

  @Before
  fun evening() {
    setNow(time(8, 20))
    load(plan(twoDays))
  }

  @Test
  fun `rings once per day and says what is first`() {
    assertEquals(time(9, 7), nextClock())
    setNow(time(9, 7))
    fire(Scheduler.WAKE)
    assertEquals(AlarmService::class.java.name, startedService()?.component?.className)
    assertNotNull(notification("morning"))
    assertEquals(time(10, 7), nextClock())
    fire(Scheduler.WAKE)
    assertNull(startedService())
  }

  @Test
  fun `not coming turns off one day and turns itself back on`() {
    Scheduler.setSkipping(app, true)
    assertEquals("2026-12-09", store.skipDate)
    assertEquals(time(10, 7), nextClock())
    setNow(time(9, 7))
    fire(Scheduler.SKIP_OVER)
    assertNull(store.skipDate)
    assertNull(startedService())
    assertEquals(time(10, 7), nextClock())
    // The first lesson of the skipped day turns out to be later: still no alarm that day.
    load(plan(wake(9, time(9, 9), time(9, 10)) + "," + wake(10, time(10, 7), time(10, 8, 15))))
    assertEquals(time(10, 7), nextClock())
  }

  @Test
  fun `not coming can be undone`() {
    Scheduler.setSkipping(app, true)
    Scheduler.setSkipping(app, false)
    assertEquals(time(9, 7), nextClock())
  }

  @Test
  fun `rings after a restart if the phone was off at the time`() {
    setNow(time(9, 7, 20))
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertEquals(AlarmService::class.java.name, startedService()?.component?.className)
  }

  @Test
  fun `stays quiet after a restart once the lesson has begun`() {
    setNow(time(9, 8, 20))
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertNull(startedService())
    assertEquals(time(10, 7), nextClock())
  }

  @Test
  fun `homework is shown and a disabled kind is not`() {
    val at = time(8, 21)
    load(plan(homework = """{"at":$at,"title":"Homework for tomorrow","text":"Biologi B: kap. 1"}"""))
    setNow(at)
    fire(Scheduler.HOMEWORK, at)
    assertNotNull(notification("homework"))
    Notifications.show(app, store.plan, "problems", "x", "y")
    assertNull(notification("problems"))
  }

  // ───────────────────────── what could make an alarm get lost ─────────────────────────

  private fun rang(): Boolean {
    val services = generateSequence { startedService() }.toList()
    return services.any { it.component?.className == AlarmService::class.java.name && it.action == null }
  }

  @Test
  fun `an alarm that is due while something else happens still rings`() {
    setNow(time(9, 7))
    fire(Scheduler.REFRESH_WIDGETS) // plans everything again just before Android delivers the alarm
    assertTrue(rang())
    fire(Scheduler.WAKE)
    assertFalse(rang())
  }

  @Test
  fun `an alarm that is due while a new plan arrives still rings`() {
    for ((day, background) in listOf(9 to true, 10 to false)) {
      setNow(time(day, 7) + 500)
      AlarmEngineModule.setPlan(app, plan(twoDays), background)
      assertTrue(rang())
      AlarmEngineModule.setPlan(app, plan(twoDays), background)
      assertFalse(rang())
    }
  }

  @Test
  fun `someone who changes the time while awake isn't woken, but a later time still counts`() {
    setNow(time(9, 6, 50))
    fun wakeAt(hour: Int, minute: Int) = plan(wake(9, time(9, hour, minute), time(9, 8, 15)))
    AlarmEngineModule.setPlan(app, wakeAt(6, 45), false)
    AlarmEngineModule.setPlan(app, wakeAt(6, 45), true)
    fire(Scheduler.REFRESH_WIDGETS)
    assertFalse(rang())
    AlarmEngineModule.setPlan(app, wakeAt(7, 0), false)
    setNow(time(9, 7))
    fire(Scheduler.WAKE)
    assertTrue(rang())
  }

  @Test
  fun `a check that finds an earlier lesson rings right away`() {
    setNow(time(9, 6, 50))
    AlarmEngineModule.setPlan(app, plan(wake(9, time(9, 6, 45), time(9, 8))), true)
    assertTrue(rang())
  }

  @Test
  fun `an alarm at the start of the lesson rings`() {
    load(plan(wake(9, time(9, 8, 15), time(9, 8, 15))))
    setNow(time(9, 8, 15))
    fire(Scheduler.WAKE)
    assertTrue(rang())
  }

  @Test
  fun `a snooze that ended while the phone was off only rings if it still makes sense`() {
    store.handledDate = "2026-12-09"
    store.snoozeUntil = time(9, 7, 9)
    setNow(time(9, 7, 40))
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertTrue(rang())
    store.snoozeUntil = time(9, 7, 9)
    setNow(time(9, 20))
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertFalse(rang())
    assertEquals(0, store.snoozeUntil)
  }

  @Test
  fun `an alarm that is cut off rings again and one that is stopped doesn't`() {
    setNow(time(9, 7))
    fire(Scheduler.WAKE)
    rang()
    val service = Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1)
    assertEquals(time(9, 7, 2), nextClock())
    service.destroy() // the user didn't do this
    setNow(time(9, 7, 2))
    fire(Scheduler.SNOOZE_OVER)
    assertTrue(rang())

    val again = Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1).get()
    again.onStartCommand(AlarmService.stopIntent(app), 0, 2)
    assertEquals(0, store.snoozeUntil)
    assertEquals(time(10, 7), nextClock())
  }

  @Test
  fun `a phone with its alarm volume all the way down still makes a sound`() {
    val audio = app.getSystemService(AudioManager::class.java)
    audio.setStreamVolume(AudioManager.STREAM_ALARM, 0, 0)
    setNow(time(9, 7))
    val service = Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1).get()
    assertTrue(audio.getStreamVolume(AudioManager.STREAM_ALARM) > 0)
    service.onStartCommand(AlarmService.stopIntent(app), 0, 2)
    assertEquals(0, audio.getStreamVolume(AudioManager.STREAM_ALARM))
  }

  @Test
  fun `a check that was missed is made after a restart, and after moving to another time zone`() {
    load(plan(checks = """{"at":${time(8, 21)},"reason":"routine","date":null}"""))
    val checks = { generateSequence { startedService() }.count { it.component?.className == ScheduleCheckService::class.java.name } }
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertEquals(0, checks())
    fire(Intent.ACTION_TIMEZONE_CHANGED)
    assertEquals(1, checks())
    setNow(time(8, 22))
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertEquals(1, checks())
  }

  // ───────────────────────── assignments ─────────────────────────

  private fun deadline(from: Long, at: Long, title: String = "Essay") =
    """{"key":"1@$at","from":$from,"deadline":$at,"title":"$title","text":"Due Fri 11 Dec at 22:00","link":"studiealarm://assignment?id=1"}"""

  private fun countdown(at: Long) = notification("deadlines:1@$at") as android.app.Notification?

  private fun timerOf(at: Long, big: Boolean = true): Chronometer {
    val n = countdown(at)!!
    @Suppress("DEPRECATION")
    return inflate(if (big) n.bigContentView else n.contentView).findViewById(R.id.deadline_timer)
  }

  private fun nextDeadlineChange() = shadowOf(app.getSystemService(Context.ALARM_SERVICE) as AlarmManager)
    .scheduledAlarms.firstOrNull { shadowOf(it.operation).savedIntent.action == Scheduler.DEADLINE }?.triggerAtTime

  @Test
  fun `a deadline counts down in days and hours until it has passed`() {
    val due = time(11, 22)
    load(plan(deadlines = deadline(time(9, 20), due)))
    assertNull(countdown(due))
    assertEquals(time(9, 20), nextDeadlineChange())

    setNow(time(9, 20))
    fire(Scheduler.DEADLINE)
    assertEquals("2 days 2:00:00", timerOf(due).text.toString())
    assertTrue(timerOf(due).isCountDown)
    assertEquals(time(9, 22), nextDeadlineChange())
    draw("deadline-big", inflate(Deadlines.views(app, R.layout.deadline_big, store.plan.deadlines[0], 2, SystemClock.elapsedRealtime() + 7_200_000)), 340, 120)
    draw("deadline-small", inflate(Deadlines.views(app, R.layout.deadline_small, store.plan.deadlines[0], 2, SystemClock.elapsedRealtime() + 7_200_000)), 340, 48)

    setNow(time(9, 22))
    fire(Scheduler.DEADLINE)
    assertEquals("1 day 24:00:00", timerOf(due).text.toString())
    setNow(time(11, 19, 30))
    fire(Scheduler.DEADLINE)
    assertEquals("2:30:00", timerOf(due).text.toString())
    assertEquals(due, nextDeadlineChange())

    setNow(due)
    fire(Scheduler.DEADLINE)
    assertNull(countdown(due))
    assertNull(nextDeadlineChange())
  }

  @Test
  fun `a countdown makes a sound once and disappears when the assignment is handed in`() {
    val due = time(11, 22)
    load(plan(deadlines = deadline(time(8, 12), due)))
    assertTrue(countdown(due)!!.flags and android.app.Notification.FLAG_ONLY_ALERT_ONCE != 0)
    val sound = countdown(due)!!.group
    // Android forgets all notifications when it restarts.
    app.getSystemService(NotificationManager::class.java).cancelAll()
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertNotNull(countdown(due))
    assertTrue(sound != countdown(due)!!.group) // that is how NotificationCompat makes one silent
    load(plan())
    assertNull(countdown(due))
  }

  @Test
  fun `a countdown that was swiped away stays away until the deadline is moved`() {
    val due = time(11, 22)
    val from = time(8, 12)
    load(plan(deadlines = deadline(from, due)))
    val dismissed = shadowOf(countdown(due)!!.deleteIntent).savedIntent
    app.getSystemService(NotificationManager::class.java).cancelAll()
    EngineReceiver().onReceive(app, dismissed)
    fire(Intent.ACTION_BOOT_COMPLETED)
    assertNull(countdown(due))
    val later = time(14, 22)
    load(plan(deadlines = deadline(from, later)))
    assertNotNull(countdown(later))
  }

  @Test
  fun `the button of an invitation says it is working and hands over the work`() {
    Notifications.show(
      app, store.plan,
      """{"kind":"invitations","id":"invitation-7","title":"You are invited to X","text":"Essay",
        "link":"studiealarm://assignment?id=1","button":{"title":"Join","waiting":"Joining X","work":"{\"group\":7}"}}"""
    )
    val shown = notification("invitation-7")
    assertEquals("studiealarm://assignment?id=1", shadowOf(shown.contentIntent).savedIntent.dataString)
    assertEquals("Join", shown.actions.single().title)
    EngineReceiver().onReceive(app, shadowOf(shown.actions.single().actionIntent).savedIntent)

    val service = generateSequence { startedService() }.first { it.hasExtra("work") }
    assertEquals("button", service.getStringExtra("reason"))
    assertEquals("{\"group\":7}", service.getStringExtra("work"))
    val waiting = notification("invitation-7")
    assertEquals("Joining X", waiting.extras.getString("android.title"))
    assertNull(waiting.actions)

    Notifications.show(
      app, store.plan, """{"kind":"invitations","id":"invitation-7","title":"You have joined X","text":"Essay","link":"studiealarm://assignment?id=1"}"""
    )
    assertEquals("You have joined X", notification("invitation-7").extras.getString("android.title"))
  }

  @Test
  fun `checks start the background service`() {
    fire(Scheduler.CHECK, reason = "wake")
    assertEquals(ScheduleCheckService::class.java.name, startedService()?.component?.className)
  }

  @Test
  fun `the alarm service rings, snoozes and stops`() {
    setNow(time(9, 7))
    val service = Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1)
    assertTrue(AlarmService.ringing)
    service.get().onStartCommand(AlarmService.snoozeIntent(app), 0, 2)
    assertFalse(AlarmService.ringing)
    assertEquals(time(9, 7, 9), nextClock())
    setNow(time(9, 7, 9))
    fire(Scheduler.SNOOZE_OVER)
    assertEquals(0, store.snoozeUntil)
    assertEquals(AlarmService::class.java.name, startedService()?.component?.className)
  }

  @Test
  fun `a snoozed alarm can be turned off`() {
    setNow(time(9, 7))
    val service = Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1).get()
    val shown = {
      shadowOf(app.getSystemService(NotificationManager::class.java))
        .getNotification(Notifications.SNOOZE_ID)?.extras?.getString("android.title")
    }
    service.onStartCommand(AlarmService.snoozeIntent(app), 0, 2)
    assertEquals("Snoozed until 07:09", shown())
    service.onStartCommand(AlarmService.stopIntent(app), 0, 3)
    assertEquals(null, shown())
    assertEquals(0, store.snoozeUntil)
    assertTrue(nextClock() != time(9, 7, 9))
  }

  @Test
  fun `speaks the language chosen in the app`() {
    Notifications.show(app, store.plan, "homework", "Homework for tomorrow", "")
    fun channel() = app.getSystemService(NotificationManager::class.java).getNotificationChannel("homework-silent").name
    if (Build.VERSION.SDK_INT >= 26) assertEquals("Homework for the next day", channel())

    load(plan(twoDays, language = "da"))
    val title = { inflate(SkipWidget.views(app)).findViewById<TextView>(R.id.skip_title).text.toString() }
    assertEquals("Kommer i morgen", title())
    Scheduler.setSkipping(app, true)
    assertEquals("Kommer ikke i morgen", title())
    draw("skip-on-da", inflate(SkipWidget.views(app)), 170, 60)
    Scheduler.setSkipping(app, false)
    assertEquals("ons. 9. dec.", Dates.label(app.inAppLanguage(), "2026-12-09"))
    draw("schedule-da", inflate(ScheduleWidget.views(app, 1)), 300, 300)
    Notifications.renameChannels(app)
    if (Build.VERSION.SDK_INT >= 26) assertEquals("Lektier til næste dag", channel())

    setNow(time(9, 7))
    fire(Scheduler.WAKE)
    assertEquals("Første lektion: Biologi B", notification("morning").extras.getString("android.title"))
    Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1)
    val activity = Robolectric.buildActivity(AlarmActivity::class.java).setup().get()
    assertEquals("Udsæt 9 min", activity.findViewById<TextView>(R.id.alarm_snooze).text.toString())
    draw("alarm-da", activity.findViewById<ViewGroup>(android.R.id.content), 400, 800)
  }

  @Test
  @Config(qualifiers = "da")
  fun `a Danish phone doesn't change the choice of English`() {
    load(plan(twoDays, language = "en"))
    assertEquals("Coming tomorrow", inflate(SkipWidget.views(app)).findViewById<TextView>(R.id.skip_title).text.toString())
    assertEquals("Wed 9 Dec", Dates.label(app.inAppLanguage(), "2026-12-09"))
  }

  // ───────────────────────── what it looks like ─────────────────────────

  private fun draw(name: String, view: View, width: Int, height: Int) {
    val d = app.resources.displayMetrics.density
    val w = (width * d).toInt()
    val h = (height * d).toInt()
    view.measure(
      View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY)
    )
    view.layout(0, 0, w, h)
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    view.draw(Canvas(bitmap))
    val dir = File("build/widget-pictures").apply { mkdirs() }
    File(dir, "$name-${Build.VERSION.SDK_INT}.png").outputStream().use {
      bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
    }
  }

  private fun inflate(views: RemoteViews): View = views.apply(app, FrameLayout(app))

  @Test
  fun `the schedule widget draws a day to scale`() {
    val lessons = listOf(
      lesson(time(9, 8, 15), time(9, 9, 15), "Biologi B", "homework"),
      lesson(time(9, 9, 35), time(9, 10, 35), "Dansk A", "note", place = "\"cluster\":1,\"lane\":0,\"lanes\":2"),
      lesson(time(9, 10), time(9, 11, 15), "Møde", "plain", place = "\"cluster\":1,\"lane\":1,\"lanes\":2"),
      lesson(time(9, 12, 15), time(9, 13, 15), "Informatik B", "plain", ignored = "\"skip\"", place = "\"cluster\":2,\"lane\":0,\"lanes\":1")
    ).joinToString(",")
    load(plan(twoDays, days = """{"date":"2026-12-09","label":"Wed 9 Dec","known":true,"lessons":[$lessons]}"""))
    assertEquals("2026-12-09", ScheduleWidget.shownDate(store, 1))

    val factory = DayFactory(app, 1).apply { onDataSetChanged() }
    assertEquals(1, factory.count)
    val day = inflate(factory.getViewAt(0))
    draw("day", day, 300, 64 * 6)
    val hour = app.resources.getDimension(R.dimen.widget_hour)
    val blocks = day.findViewById<ViewGroup>(R.id.day_lessons)
    // Children alternate between a gap and a cluster. The last lesson starts 4 h 15 min after 08:00.
    assertEquals(hour * 4.25f, blocks.getChildAt(5).top.toFloat(), 4f)
    assertEquals(hour, blocks.getChildAt(5).height.toFloat(), 4f)

    // Android marks a row of a list like this, and then refuses some ways to handle a tap.
    val row = factory.getViewAt(0)
    if (Build.VERSION.SDK_INT < 29)
      RemoteViews::class.java.getDeclaredMethod("setIsWidgetCollectionChild", Boolean::class.java)
        .apply { isAccessible = true }.invoke(row, true)
    else RemoteViews::class.java.getMethod("addFlags", Int::class.java).invoke(row, 2)
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val list = ListView(activity)
    list.tag = ScheduleWidget.open(app, template = true) // what setPendingIntentTemplate does
    // Robolectric doesn't merge the link a lesson fills in with the template, so catch it here.
    var filledIn: Intent? = null
    val context = object : ContextWrapper(activity) {
      override fun startIntentSender(
        sender: IntentSender, fill: Intent?, mask: Int, values: Int, extra: Int, options: Bundle?
      ) {
        filledIn = fill
        super.startIntentSender(sender, fill, mask, values, extra, options)
      }
    }
    list.adapter = object : ArrayAdapter<String>(activity, 0, listOf("day")) {
      override fun getView(position: Int, convertView: View?, parent: ViewGroup) = row.apply(context, parent)
    }
    activity.setContentView(list)
    shadowOf(Looper.getMainLooper()).idle()
    list.findViewById<View>(R.id.lesson).performClick()
    val opened = shadowOf(app).nextStartedActivity
    assertNotNull(opened)
    assertEquals("2026-12-09T08:15|Biologi B", (filledIn?.data ?: opened.data)?.getQueryParameter("key"))

    draw("schedule", inflate(ScheduleWidget.views(app, 1)), 300, 300)
    Scheduler.setSkipping(app, true)
    factory.onDataSetChanged()
    draw("day-not-coming", inflate(factory.getViewAt(0)), 300, 64 * 6)
  }

  @Test
  fun `the widgets follow the dark mode of the app`() {
    val lessons = listOf(
      lesson(time(9, 8, 15), time(9, 9, 15), "Biologi B", "homework"),
      lesson(time(9, 9, 30), time(9, 10, 30), "Dansk A", "note", place = "\"cluster\":1,\"lane\":0,\"lanes\":1"),
      lesson(time(9, 10, 45), time(9, 11, 45), "Fysik B", "plain", place = "\"cluster\":2,\"lane\":0,\"lanes\":1"),
      lesson(time(9, 12, 15), time(9, 13, 15), "Informatik B", "plain", ignored = "\"skip\"", place = "\"cluster\":3,\"lane\":0,\"lanes\":1")
    ).joinToString(",")
    val colors = listOf(false, true).map { dark ->
      load(plan(twoDays, dark = dark, days = """{"date":"2026-12-09","label":"Wed 9 Dec","known":true,"lessons":[$lessons]}"""))
      val name = if (dark) "dark" else "light"
      val day = inflate(DayFactory(app, 1).apply { onDataSetChanged() }.getViewAt(0))
      val widget = inflate(ScheduleWidget.views(app, 1))
      // The list is only filled in on a home screen, so the day is drawn on its own, on the same background.
      day.setBackgroundResource(WidgetColors.of(store.plan).background)
      draw("mode-$name-day", day, 300, 64 * 6)
      draw("mode-$name-schedule", widget, 300, 100)
      draw("mode-$name-skip", inflate(SkipWidget.views(app)), 170, 60)
      day.findViewById<TextView>(R.id.lesson_title).currentTextColor to widget.findViewById<TextView>(R.id.schedule_empty).currentTextColor
    }
    assertEquals(0xFF333333.toInt() to 0xFF5B6B7A.toInt(), colors[0])
    assertEquals(0xFFE8EDF1.toInt() to 0xFF9AABBA.toInt(), colors[1])
  }

  @Test
  fun `the arrows move the schedule widget and the date brings it back`() {
    fun move(by: Int) = ScheduleWidget().onReceive(
      app, Intent("expo.modules.alarmengine.MOVE_DAY").putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 1).putExtra("by", by)
    )
    move(1)
    move(1)
    assertEquals("2026-12-10", ScheduleWidget.shownDate(store, 1))
    move(0)
    assertEquals("2026-12-08", ScheduleWidget.shownDate(store, 1))
  }

  @Test
  @Config(sdk = [34, 35]) // before Android 12 the lessons come from ScheduleWidgetService
  fun `the schedule widget gets its date and its lessons in one update`() {
    fun day(day: Int, title: String) =
      """{"date":"2026-12-${"%02d".format(day)}","label":"Day $day","known":true,"lessons":[${lesson(time(day, 8, 15), time(day, 9, 15), title, "plain")}]}"""
    load(plan(days = day(9, "Biologi B") + "," + day(10, "Dansk A")))
    // The home screen keeps one view and applies every update to it.
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val home = AppWidgetHostView(activity)
    home.addView(ScheduleWidget.views(app, 1).apply(activity, home))
    activity.setContentView(home)
    fun tap(by: Int) {
      ScheduleWidget().onReceive(
        app, Intent("expo.modules.alarmengine.MOVE_DAY").putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 1).putExtra("by", by)
      )
      ScheduleWidget.views(app, 1).reapply(activity, home.getChildAt(0))
      shadowOf(Looper.getMainLooper()).idle()
    }
    fun date() = home.findViewById<TextView>(R.id.schedule_day).text.toString()
    // findViewById doesn't look inside the rows on newer versions.
    fun inside(view: View): Sequence<View> = sequence {
      yield(view)
      if (view is ViewGroup) for (i in 0 until view.childCount) yieldAll(inside(view.getChildAt(i)))
    }
    fun lesson() = inside(home).firstOrNull { it.id == R.id.lesson_title }?.let { (it as TextView).text.toString() }
    tap(0)
    assertEquals(Dates.label(app, "2026-12-09") to "Biologi B", date() to lesson())
    tap(1)
    assertEquals(Dates.label(app, "2026-12-10") to "Dansk A", date() to lesson())
    tap(1)
    assertEquals(Dates.label(app, "2026-12-11") to null, date() to lesson())
    tap(-1)
    assertEquals(Dates.label(app, "2026-12-10") to "Dansk A", date() to lesson())

    // A tap on a lesson still opens that lesson.
    draw("schedule-with-lessons", home.getChildAt(0), 300, 300)
    assertTrue(inside(home).first { it.id == R.id.lesson }.performClick())
    assertNotNull(shadowOf(app).nextStartedActivity)
  }

  @Test
  fun `the not coming widget shows its state and toggles`() {
    val title = { inflate(SkipWidget.views(app)).findViewById<TextView>(R.id.skip_title).text.toString() }
    assertEquals("Coming tomorrow", title())
    draw("skip-off", inflate(SkipWidget.views(app)), 170, 60)
    SkipWidget().onReceive(app, Intent("expo.modules.alarmengine.TOGGLE_SKIP"))
    assertEquals("Not coming tomorrow", title())
    draw("skip-on", inflate(SkipWidget.views(app)), 170, 60)
  }

  @Test
  fun `the not coming widget opens the app when Studie+ needs a reason`() {
    val tap = {
      shadowOf(app).clearNextStartedActivities()
      inflate(SkipWidget.views(app)).findViewById<View>(R.id.skip_root).performClick()
      shadowOf(Looper.getMainLooper()).idle()
      shadowOf(app).nextStartedActivity?.dataString
    }
    assertNull(tap())
    Scheduler.setSkipping(app, false)

    load(plan(twoDays, absence = """{"ask":true,"registered":null}"""))
    assertEquals("studiealarm://skip?date=2026-12-09", tap())
    assertNull(store.skipDate)
    Scheduler.setSkipping(app, true)
    assertNull(tap()) // only the alarm was turned off

    Scheduler.setSkipping(app, true)
    load(plan(twoDays, absence = """{"ask":false,"registered":"2026-12-09"}"""))
    assertEquals("studiealarm://undo?date=2026-12-09", tap())
    assertEquals("2026-12-09", store.skipDate)

    Scheduler.setSkipping(app, false)
    load(plan(absence = """{"ask":true,"registered":null}"""))
    assertEquals("studiealarm://skip?date=2026-12-09", tap())
  }

  @Test
  fun `the alarm screen shows the first lesson`() {
    setNow(time(9, 7))
    Robolectric.buildService(AlarmService::class.java, Intent()).create().startCommand(0, 1)
    val activity = Robolectric.buildActivity(AlarmActivity::class.java).setup().get()
    assertEquals("Biologi B", activity.findViewById<TextView>(R.id.alarm_lesson_title).text.toString())
    draw("alarm", activity.findViewById<ViewGroup>(android.R.id.content), 400, 800)
    activity.findViewById<View>(R.id.alarm_stop).performClick()
    assertTrue(generateSequence { startedService() }.any { it.action == "stop" })
  }

  @Test
  fun `an important problem makes a sound although problems are silent`() {
    fun isSilent() = NotificationCompat.getGroup(notification("morning")) == "silent"
    Notifications.show(app, store.plan, "morning", "title", "text")
    assertTrue(isSilent())
    Notifications.show(app, store.plan, "morning", "title", "text", loud = true)
    assertFalse(isSilent())
    // One that is turned off stays off.
    Notifications.show(app, store.plan, "problems", "title", "text", loud = true)
    assertNull(notification("problems"))
  }

  // ───────────────────────── updates of the app ─────────────────────────

  private val apk = "https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases/download/v2.0/studieplus-alarm.apk"
  private val downloads get() = shadowOf(app.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager)

  private fun installed(status: Int, question: Intent? = null) = Updater.installed(
    app, Intent().putExtra(PackageInstaller.EXTRA_STATUS, status).putExtra(Intent.EXTRA_INTENT, question)
  )

  @Test
  fun `only downloads versions of this app`() {
    assertThrows(IllegalArgumentException::class.java) { Updater.start(app, "https://example.com/studieplus-alarm.apk", "2.0", false, false) }
    assertThrows(IllegalArgumentException::class.java) { Updater.start(app, apk, "../2.0", false, false) }
    assertNull(Updater.progress(app))
  }

  @Test
  fun `a download that waits for wifi is started again when the user asks for it`() {
    Updater.start(app, apk, "2.0", automatic = true, wifiOnly = true)
    val first = store.update!!
    shadowOf(downloads.getRequest(first.download)).setStatus(DownloadManager.STATUS_PAUSED)
    Updater.start(app, apk, "2.0", automatic = true, wifiOnly = true)
    assertEquals(first, store.update)
    Updater.start(app, apk, "2.0", automatic = false, wifiOnly = false)
    assertFalse(store.update!!.automatic)
    assertEquals(1, downloads.requestCount)
    assertEquals("2.0", Updater.progress(app)!!["version"])
  }

  @Test
  fun `an automatic update stays away from the alarm`() {
    val inBackground = ActivityManager.RunningAppProcessInfo().apply {
      pid = Process.myPid()
      importance = ActivityManager.RunningAppProcessInfo.IMPORTANCE_SERVICE
    }
    shadowOf(app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).setProcesses(listOf(inBackground))
    assertTrue(Updater.isGoodMoment(app, Clock.now()))
    assertFalse(Updater.isGoodMoment(app, time(9, 6, 15)))
    assertFalse(Updater.isGoodMoment(app, time(9, 7, 30)))
    store.snoozeUntil = time(9, 20)
    assertFalse(Updater.isGoodMoment(app, Clock.now()))
  }

  @Test
  fun `says why an update failed, and asks in a notification when nobody is waiting`() {
    store.update = Update("2.0", 1, false, null)
    installed(PackageInstaller.STATUS_FAILURE_CONFLICT)
    assertEquals("OTHER_KEY", Updater.progress(app)!!["failure"])

    store.update = Update("2.0", 1, false, null)
    installed(PackageInstaller.STATUS_PENDING_USER_ACTION, Intent("question"))
    assertEquals("question", shadowOf(app).nextStartedActivity.action)

    store.update = Update("2.0", 1, true, null)
    installed(PackageInstaller.STATUS_PENDING_USER_ACTION, Intent("question"))
    assertNull(shadowOf(app).nextStartedActivity)
    val shown = shadowOf(app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).getNotification(null, 4)
    assertEquals("Version 2.0 is ready. Tap to install it.", shown.extras.getString("android.title"))
  }
}
