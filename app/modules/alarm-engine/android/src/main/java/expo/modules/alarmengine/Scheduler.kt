package expo.modules.alarmengine

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.UserManager
import android.util.Log

/** Turns the stored plan into system alarms. Safe to call at any time: it always starts over. */
object Scheduler {
  const val WAKE = "expo.modules.alarmengine.WAKE"
  const val SNOOZE_OVER = "expo.modules.alarmengine.SNOOZE_OVER"
  const val SKIP_OVER = "expo.modules.alarmengine.SKIP_OVER"
  const val HOMEWORK = "expo.modules.alarmengine.HOMEWORK"
  const val DEADLINE = "expo.modules.alarmengine.DEADLINE"
  const val DEADLINE_DISMISSED = "expo.modules.alarmengine.DEADLINE_DISMISSED"
  const val BUTTON = "expo.modules.alarmengine.BUTTON"
  const val CHECK = "expo.modules.alarmengine.CHECK"
  const val REFRESH_WIDGETS = "expo.modules.alarmengine.REFRESH_WIDGETS"
  const val EXTRA_TIME = "time"
  const val EXTRA_REASON = "reason"

  /** Called after every change of the plan or the state. */
  fun reschedule(context: Context) {
    val store = Store(context)
    val plan = store.plan
    val now = Clock.now()

    endOldSkip(store, plan, now)

    val wake = plan.wakes.firstOrNull { it.at > now && it.date != store.handledDate && it.date != store.skipDate }
    setClock(context, WAKE, wake?.at)

    setSnooze(context, store.snoozeUntil.takeIf { it > now })

    set(context, SKIP_OVER, store.skipDate?.let { skipEnd(plan, it) })

    val homework = plan.homework.firstOrNull { it.at > now }
    set(context, HOMEWORK, homework?.at)

    Deadlines.update(context, store, plan, now)
    set(context, DEADLINE, Deadlines.nextChange(plan, now))

    val check = plan.checks.firstOrNull {
      it.at > now && (it.date == null || (it.date != store.skipDate && it.date != store.handledDate))
    }
    set(context, CHECK, check?.at) { putExtra(EXTRA_REASON, check?.reason) }

    // The widget moves on when the last lesson of the day it shows is over, and at midnight.
    val midnight = Dates.startOf(Dates.plusDays(Dates.key(now), 1))
    val dayOver = plan.days.firstOrNull { it.date == WidgetDays.defaultDate(plan, now) }
      ?.lessons?.filter { !it.ignored }?.maxOfOrNull { it.end }
    val refresh = listOfNotNull(midnight, dayOver).filter { it > now }.min()
    // Not a waking alarm: nobody sees the widget while the phone sleeps.
    manager(context).set(AlarmManager.RTC, refresh, pending(context, REFRESH_WIDGETS, refresh))
  }

  fun setSnooze(context: Context, at: Long?) = setClock(context, SNOOZE_OVER, at)

  /** The next day with an alarm, also if it is being skipped. */
  fun nextWake(store: Store, plan: Plan, now: Long): Wake? =
    plan.wakes.firstOrNull { it.at > now && it.date != store.handledDate }

  /** How late an alarm may still ring when the lesson has begun. It can be set to the start of the lesson itself. */
  const val LATE = 10 * 60_000L

  /** An alarm whose time has passed while its first lesson hasn't begun yet, and that never rang. */
  fun missedWake(store: Store, plan: Plan, now: Long): Wake? =
    pastWake(store, plan, now)?.takeIf { it.date != store.quietDate }

  /** The same, also if the user was awake when its time was set. */
  fun pastWake(store: Store, plan: Plan, now: Long): Wake? =
    plan.wakes.firstOrNull {
      now >= it.at && now < maxOf(it.lessonStart, it.at + LATE) &&
        it.date != store.handledDate && it.date != store.skipDate
    }

  /** The day that "not coming" is about: the next one with an alarm, or tomorrow if there is none. */
  fun dayToSkip(store: Store, plan: Plan, now: Long): String =
    nextWake(store, plan, now)?.date ?: Dates.plusDays(Dates.key(now), 1)

  /** Turns "not coming" on or off. */
  fun setSkipping(context: Context, skip: Boolean) {
    val store = Store(context)
    store.skipDate = if (skip) dayToSkip(store, store.plan, Clock.now()) else null
    stateChanged(context)
  }

  /** Reschedules and shows the new state everywhere. */
  fun stateChanged(context: Context) {
    reschedule(context)
    // Widgets don't exist until the first unlock after a restart, and asking for them then is an error.
    if ((context.getSystemService(Context.USER_SERVICE) as UserManager).isUserUnlocked) {
      SkipWidget.update(context)
      ScheduleWidget.update(context)
    }
    AlarmEngineModule.stateChanged()
  }

  /** "Not coming" lasts until the time the alarm would have rung. */
  private fun skipEnd(plan: Plan, date: String): Long =
    plan.wakes.firstOrNull { it.date == date }?.at ?: Dates.startOf(Dates.plusDays(date, 1))

  private fun endOldSkip(store: Store, plan: Plan, now: Long) {
    val date = store.skipDate ?: return
    if (skipEnd(plan, date) > now) return
    store.handledDate = date // or a later change of that day's schedule could still ring
    store.skipDate = null
  }

  // ───────────────────────── AlarmManager ─────────────────────────

  private fun manager(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  private fun pending(
    context: Context,
    action: String,
    time: Long,
    extras: Intent.() -> Unit = {}
  ): PendingIntent {
    val intent = Intent(context, EngineReceiver::class.java).setAction(action).putExtra(EXTRA_TIME, time)
    intent.extras()
    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  /** An alarm clock alarm: exact, wakes the phone from any sleep state, and shows in the status bar. */
  private fun setClock(context: Context, action: String, at: Long?) {
    val operation = pending(context, action, at ?: 0)
    if (at == null) return manager(context).cancel(operation)
    val show = PendingIntent.getActivity(
      context, 0, openApp(context), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    try {
      manager(context).setAlarmClock(AlarmManager.AlarmClockInfo(at, show), operation)
    } catch (e: SecurityException) {
      Log.w(TAG, "Exact alarms aren't allowed, the alarm can be late", e)
      manager(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation)
    }
  }

  private fun set(context: Context, action: String, at: Long?, extras: Intent.() -> Unit = {}) {
    val operation = pending(context, action, at ?: 0, extras)
    if (at == null) return manager(context).cancel(operation)
    try {
      manager(context).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation)
    } catch (e: SecurityException) {
      manager(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation)
    }
  }

  fun openApp(context: Context): Intent =
    context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?: Intent().setPackage(context.packageName)

  const val TAG = "AlarmEngine"
}
