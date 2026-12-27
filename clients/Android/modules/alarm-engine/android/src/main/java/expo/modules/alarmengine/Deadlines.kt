package expo.modules.alarmengine

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlin.math.abs

/**
 * One notification per deadline, with a timer that counts down: "2 days 03:12:45".
 * Android runs the timer itself, but it only knows hours. So it counts down to the end of the current day before
 * the deadline, and the days in front of it are changed here once a day.
 */
object Deadlines {
  private const val KIND = "deadlines"
  private const val DAY = 86_400_000L
  private const val EXTRA_KEY = "deadline-key"
  private const val EXTRA_LOOK = "deadline-look"
  private const val EXTRA_BASE = "deadline-base"

  /** The clock of the timer can only be off by this much, or it is started again. */
  private const val TOLERANCE_MS = 2_000L

  /** The next moment at which a notification has to appear, change or disappear. */
  fun nextChange(plan: Plan, now: Long): Long? =
    plan.deadlines.filter { it.deadline > now }
      .minOfOrNull { if (it.from > now) it.from else it.deadline - daysLeft(it, now) * DAY }

  private fun daysLeft(d: Deadline, now: Long): Long = (d.deadline - now - 1) / DAY

  /** Shows what should be visible now, and nothing else. Leaves alone what already looks right. */
  fun update(context: Context, store: Store, plan: Plan, now: Long) {
    val manager = context.getSystemService(NotificationManager::class.java)
    val visible = manager.activeNotifications.filter { it.tag?.startsWith("$KIND:") == true }.associateBy { it.tag }
    val due = plan.deadlines.filter { it.from <= now && it.deadline > now }
    val wanted = due.filter { it.key !in store.dismissedDeadlines }

    for (tag in visible.keys - wanted.map(::tagOf).toSet()) manager.cancel(tag, 0)
    for (d in wanted) show(context, plan, d, now, visible[tagOf(d)], again = d.key in store.shownDeadlines)

    // Only as long as it matters. Something that isn't due yet can become due again.
    val keys = due.map { it.key }.toSet()
    store.shownDeadlines = keys
    store.dismissedDeadlines = store.dismissedDeadlines.intersect(keys)
  }

  /** The user swiped it away, so it stays away. */
  fun dismissed(store: Store, intent: Intent) {
    val key = intent.getStringExtra(EXTRA_KEY) ?: return
    store.dismissedDeadlines = store.dismissedDeadlines + key
  }

  private fun tagOf(d: Deadline) = "$KIND:${d.key}"

  @SuppressLint("MissingPermission") // without the permission Android just drops it
  private fun show(context: Context, plan: Plan, d: Deadline, now: Long, old: StatusBarNotification?, again: Boolean) {
    val days = daysLeft(d, now)
    val base = SystemClock.elapsedRealtime() + (d.deadline - days * DAY - now)
    val channel = Notifications.channelFor(context, plan, KIND)
    val look = listOf(channel, plan.language, days, d.title, d.text).joinToString("|")
    val extras = old?.notification?.extras
    if (extras?.getString(EXTRA_LOOK) == look && abs(extras.getLong(EXTRA_BASE) - base) < TOLERANCE_MS) return

    val dismiss = PendingIntent.getBroadcast(
      context, 0,
      Intent(context, EngineReceiver::class.java).setAction(Scheduler.DEADLINE_DISMISSED)
        .setData(Uri.fromParts("deadline", d.key, null)) // or all of them would share one intent
        .putExtra(EXTRA_KEY, d.key),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.engine_alarm)
      // For watches and everything else that doesn't show the views below.
      .setContentTitle(d.title)
      .setContentText(d.text)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(views(context, R.layout.deadline_small, d, days, base))
      .setCustomBigContentView(views(context, R.layout.deadline_big, d, days, base))
      .setContentIntent(Notifications.open(context, d.link))
      .setDeleteIntent(dismiss)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setSilent(again || plan.isSilent(KIND))
      .setTimeoutAfter(d.deadline - now)
      .addExtras(Bundle().apply {
        putString(EXTRA_LOOK, look)
        putLong(EXTRA_BASE, base)
      })
      .build()
    NotificationManagerCompat.from(context).notify(tagOf(d), 0, notification)
  }

  internal fun views(context: Context, layout: Int, d: Deadline, days: Long, base: Long): RemoteViews {
    // The timer puts "03:12:45" in place of %s.
    val format = if (days == 0L) null
    else context.inAppLanguage().resources.getQuantityString(R.plurals.countdown_days, days.toInt(), days.toInt())
    return RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.deadline_title, d.title)
      setTextViewText(R.id.deadline_text, d.text)
      setChronometer(R.id.deadline_timer, base, format, true)
      setChronometerCountDown(R.id.deadline_timer, true)
    }
  }
}
