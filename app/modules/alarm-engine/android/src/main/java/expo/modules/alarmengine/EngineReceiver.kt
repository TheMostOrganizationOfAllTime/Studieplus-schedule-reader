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
      Scheduler.WAKE -> ringIfDue(context, store, now)

      Scheduler.SNOOZE_OVER -> {
        store.snoozeUntil = 0
        AlarmService.ring(context)
      }

      Scheduler.HOMEWORK ->
        store.plan.homework.firstOrNull { it.at == time }?.let {
          Notifications.show(context, store.plan, "homework", it.title, it.text)
        }

      // Scheduler.DEADLINE needs nothing here: the countdowns are brought up to date below, like after any change.
      Scheduler.DEADLINE_DISMISSED -> Deadlines.dismissed(store, intent)

      Scheduler.BUTTON -> Notifications.buttonTapped(context, store.plan, intent)

      Scheduler.CHECK -> ScheduleCheckService.start(context, intent.getStringExtra(Scheduler.EXTRA_REASON))

      Scheduler.REFRESH_WIDGETS -> ScheduleWidget.backToDefaultDay(context)

      // The phone was off when the alarm should have rung.
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_LOCKED_BOOT_COMPLETED -> {
        if (store.snoozeUntil in 1..now) {
          store.snoozeUntil = 0
          AlarmService.ring(context)
        }
        ringIfDue(context, store, now)
      }
    }
    Scheduler.stateChanged(context)
  }

  companion object {
    /** Rings if there is an alarm that should have rung by now, and says what the day starts with. */
    fun ringIfDue(context: Context, store: Store, now: Long) {
      val plan = store.plan
      val wake = Scheduler.missedWake(store, plan, now) ?: return
      store.handledDate = wake.date
      AlarmService.ring(context)
      val title = context.inAppLanguage().getString(R.string.first_lesson_is, wake.title)
      Notifications.show(context, plan, "morning", title, wake.text)
    }
  }
}
