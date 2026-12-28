package expo.modules.alarmengine

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Receives every system alarm set by Scheduler, and the moments at which Android forgets them. */
class EngineReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val store = Store(context)
    val now = Clock.now()
    val time = intent.getLongExtra(Scheduler.EXTRA_TIME, now)

    when (intent.action) {
      // Scheduler.WAKE and Scheduler.SNOOZE_OVER need nothing here: whatever is due rings below.
      Scheduler.HOMEWORK ->
        store.plan.homework.firstOrNull { it.at == time }?.let {
          Notifications.show(context, store.plan, "homework", it.title, it.text)
        }

      // Scheduler.DEADLINE needs nothing here: the countdowns are brought up to date below, like after any change.
      Scheduler.DEADLINE_DISMISSED -> Deadlines.dismissed(store, intent)

      Scheduler.BUTTON -> Notifications.buttonTapped(context, store.plan, intent)

      Scheduler.CHECK -> ScheduleCheckService.start(context, intent.getStringExtra(Scheduler.EXTRA_REASON))

      Scheduler.REFRESH_WIDGETS -> ScheduleWidget.backToDefaultDay(context)

      // The lessons are at other moments now, or a new version may understand them better.
      Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_MY_PACKAGE_REPLACED ->
        if (store.plan.checks.isNotEmpty()) ScheduleCheckService.start(context, "routine")

      // Every check makes a new plan, so one in the past was missed, for example because the phone was off.
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIME_CHANGED ->
        if (store.plan.checks.any { it.at <= now && it.date == null }) ScheduleCheckService.start(context, "routine")
    }
    // Always, and before anything is planned again: that only looks ahead, so an alarm that is due right now would be
    // lost. The phone can also have been off, or Android can have forgotten the alarm.
    ringIfDue(context, store, now)
    Scheduler.stateChanged(context)
    if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Updater.replaced(context)
  }

  companion object {
    /** Rings if there is an alarm that should have rung by now, and says what the day starts with. */
    fun ringIfDue(context: Context, store: Store, now: Long) {
      val plan = store.plan
      val snoozed = store.snoozeUntil
      if (snoozed in 1..now) {
        store.snoozeUntil = 0
        // Not in the evening, if the phone was off all day.
        val lessonStart = plan.wakes.firstOrNull { it.date == Dates.key(snoozed) }?.lessonStart ?: 0
        if (now < maxOf(lessonStart, snoozed + Scheduler.LATE)) AlarmService.ring(context, retry = false)
      }
      val wake = Scheduler.missedWake(store, plan, now) ?: return
      store.handledDate = wake.date
      AlarmService.ring(context)
      val title = context.inAppLanguage().getString(R.string.first_lesson_is, wake.title)
      Notifications.show(context, plan, "morning", title, wake.text)
    }
  }
}
