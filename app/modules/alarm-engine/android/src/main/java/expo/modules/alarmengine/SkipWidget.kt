package expo.modules.alarmengine

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/** A button on the home screen: coming tomorrow, or not. */
class SkipWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context)

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_TOGGLE) Scheduler.setSkipping(context, Store(context).skipDate == null)
    else super.onReceive(context, intent)
  }

  companion object {
    private const val ACTION_TOGGLE = "expo.modules.alarmengine.TOGGLE_SKIP"

    fun update(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, SkipWidget::class.java))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, views(context))
    }

    fun views(context: Context): RemoteViews {
      val store = Store(context)
      val now = Clock.now()
      val skipped = store.skipDate
      val next = Scheduler.nextWake(store, store.plan, now)
      val texts = context.inAppLanguage()
      val colors = WidgetColors.of(store.plan)
      val views = RemoteViews(context.packageName, R.layout.widget_skip)
      if (skipped != null) {
        views.setInt(R.id.skip_root, "setBackgroundResource", colors.skipOn)
        views.setImageViewResource(R.id.skip_icon, R.drawable.engine_alarm_off)
        views.setTextViewText(R.id.skip_title, texts.getString(R.string.not_coming, day(texts, skipped, now)))
        views.setTextViewText(R.id.skip_text, texts.getString(R.string.tap_to_undo))
      } else {
        views.setInt(R.id.skip_root, "setBackgroundResource", colors.skipOff)
        views.setImageViewResource(R.id.skip_icon, R.drawable.engine_alarm)
        views.setTextViewText(
          R.id.skip_title,
          if (next == null) texts.getString(R.string.no_alarm)
          else texts.getString(R.string.coming, day(texts, next.date, now))
        )
        views.setTextViewText(R.id.skip_text, next?.let { texts.getString(R.string.alarm_at, Dates.hhmm(it.at)) } ?: "")
      }
      views.setOnClickPendingIntent(
        R.id.skip_root,
        link(store, now)?.let { ScheduleWidget.open(context, it) } ?: PendingIntent.getBroadcast(
          context, 0, Intent(context, SkipWidget::class.java).setAction(ACTION_TOGGLE),
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      )
      return views
    }

    /** What to open in the app, if a tap needs more than the alarm. See App.tsx. */
    private fun link(store: Store, now: Long): Uri? {
      val plan = store.plan
      val skipped = store.skipDate
      return when {
        skipped != null -> if (skipped == plan.absence.registered) Uri.parse("studiealarm://undo?date=$skipped") else null
        plan.absence.ask -> Uri.parse("studiealarm://skip?date=${Scheduler.dayToSkip(store, plan, now)}")
        else -> null
      }
    }

    /** "today", "tomorrow" or "Mon 14 Dec" */
    private fun day(texts: Context, date: String, now: Long): String {
      val today = Dates.key(now)
      return when (date) {
        today -> texts.getString(R.string.today)
        Dates.plusDays(today, 1) -> texts.getString(R.string.tomorrow)
        else -> Dates.label(texts, date)
      }
    }
  }
}
