package expo.modules.alarmengine

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import java.util.Calendar

object WidgetDays {
  /** The same rule as defaultDay in lib/wake.ts: the day of the current or next lesson, otherwise today. */
  fun defaultDate(plan: Plan, now: Long): String =
    plan.days.flatMap { it.lessons }
      .filter { !it.ignored && it.end > now }
      .minByOrNull { it.start }
      ?.let { Dates.key(it.start) } ?: Dates.key(now)
}

/**
 * One day of the schedule, drawn like the one in the app. The home screen keeps sideways swipes for itself,
 * so arrows change the day. Up and down scrolls.
 */
class ScheduleWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context)

  override fun onDeleted(context: Context, ids: IntArray) {
    val store = Store(context)
    ids.forEach { store.setWidgetDate(it, null) }
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_MOVE) return super.onReceive(context, intent)
    val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
    val by = intent.getIntExtra(EXTRA_BY, 0)
    val store = Store(context)
    store.setWidgetDate(id, if (by == 0) null else Dates.plusDays(shownDate(store, id), by))
    update(context)
  }

  companion object {
    private const val ACTION_MOVE = "expo.modules.alarmengine.MOVE_DAY"
    private const val EXTRA_BY = "by"

    fun shownDate(store: Store, id: Int): String =
      store.widgetDate(id) ?: WidgetDays.defaultDate(store.plan, Clock.now())

    fun update(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      for (id in ids(context, manager)) {
        manager.updateAppWidget(id, views(context, id))
        // Newer versions of Android answer this by showing the widget's previous date again. See setLessons.
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < 31) manager.notifyAppWidgetViewDataChanged(id, R.id.schedule_list)
      }
    }

    fun backToDefaultDay(context: Context) {
      val store = Store(context)
      ids(context, AppWidgetManager.getInstance(context)).forEach { store.setWidgetDate(it, null) }
    }

    private fun ids(context: Context, manager: AppWidgetManager) =
      manager.getAppWidgetIds(ComponentName(context, ScheduleWidget::class.java))

    fun views(context: Context, id: Int): RemoteViews {
      val store = Store(context)
      val date = shownDate(store, id)
      val day = store.plan.days.firstOrNull { it.date == date }
      val colors = WidgetColors.of(store.plan)
      val skipped = store.skipDate == date
      val texts = context.inAppLanguage()
      val label = Dates.label(texts, date)
      val views = RemoteViews(context.packageName, R.layout.widget_schedule)
      views.setTextViewText(R.id.schedule_day, label)
      views.setContentDescription(
        R.id.schedule_day, if (skipped) texts.getString(R.string.day_not_coming, label) else label
      )
      views.setContentDescription(R.id.schedule_previous, texts.getString(R.string.previous_day))
      views.setContentDescription(R.id.schedule_next, texts.getString(R.string.next_day))
      views.setInt(
        R.id.schedule_header, "setBackgroundResource",
        if (skipped) colors.headerOff else colors.header
      )
      views.setInt(R.id.schedule_root, "setBackgroundResource", colors.background)
      views.setTextColor(R.id.schedule_empty, colors.muted)
      views.setOnClickPendingIntent(R.id.schedule_previous, move(context, id, -1))
      views.setOnClickPendingIntent(R.id.schedule_next, move(context, id, 1))
      views.setOnClickPendingIntent(R.id.schedule_day, move(context, id, 0))
      views.setTextViewText(
        R.id.schedule_empty,
        texts.getString(if (day?.known == true) R.string.no_lessons else R.string.unknown_day)
      )
      setLessons(context, views, id)
      views.setEmptyView(R.id.schedule_list, R.id.schedule_empty)
      views.setPendingIntentTemplate(R.id.schedule_list, open(context, template = true))
      views.setOnClickPendingIntent(R.id.schedule_empty, open(context))
      return views
    }

    /**
     * The lessons are sent together with the date, so the two always belong to the same day.
     * Before Android 12 a list can only be filled in afterwards, by ScheduleWidgetService.
     */
    @Suppress("DEPRECATION")
    private fun setLessons(context: Context, views: RemoteViews, id: Int) {
      if (Build.VERSION.SDK_INT >= 31) {
        val day = DayFactory(context, id).apply { onDataSetChanged() }
        val items = RemoteViews.RemoteCollectionItems.Builder()
          .setHasStableIds(day.hasStableIds())
          .setViewTypeCount(day.viewTypeCount)
        for (row in 0 until day.count) items.addItem(day.getItemId(row), day.getViewAt(row))
        views.setRemoteAdapter(R.id.schedule_list, items.build())
      } else views.setRemoteAdapter(
        R.id.schedule_list,
        Intent(context, ScheduleWidgetService::class.java)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
          .setData(Uri.parse("widget://schedule/$id")) // Android tells adapters apart by this
      )
    }

    private fun move(context: Context, id: Int, by: Int): PendingIntent = PendingIntent.getBroadcast(
      context, id * 3 + by + 1,
      Intent(context, ScheduleWidget::class.java).setAction(ACTION_MOVE)
        .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra(EXTRA_BY, by),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    /** What opens in the app: a lesson, or just the schedule. */
    fun link(key: String?): Uri? = key?.let { Uri.parse("studiealarm://lesson?key=${Uri.encode(it)}") }

    /** `template`: the lessons in the list fill in their own link, which newer versions only allow if it is mutable. */
    fun open(context: Context, link: Uri? = null, template: Boolean = false): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, link).setComponent(Scheduler.openApp(context).component)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val flag = when {
        !template -> PendingIntent.FLAG_IMMUTABLE
        Build.VERSION.SDK_INT >= 31 -> PendingIntent.FLAG_MUTABLE
        else -> 0
      }
      return PendingIntent.getActivity(
        context, if (template) 1 else 2, intent, PendingIntent.FLAG_UPDATE_CURRENT or flag
      )
    }
  }
}

class ScheduleWidgetService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
    DayFactory(applicationContext, intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0))
}

/** The list has a single, tall row with the whole day, which is what makes the day scroll. */
class DayFactory(private val context: Context, private val id: Int) : RemoteViewsService.RemoteViewsFactory {
  private var day: PlanDay? = null
  private var skipped = false
  private var colors = WidgetColors.of(Plan.EMPTY)

  override fun onDataSetChanged() {
    val store = Store(context)
    colors = WidgetColors.of(store.plan)
    val date = ScheduleWidget.shownDate(store, id)
    day = store.plan.days.firstOrNull { it.date == date }?.takeIf { it.lessons.isNotEmpty() }
    skipped = store.skipDate == date
  }

  override fun getCount() = if (day == null) 0 else 1

  override fun getViewAt(position: Int): RemoteViews {
    val row = RemoteViews(context.packageName, R.layout.widget_day)
    val lessons = day?.lessons ?: return row
    row.setOnClickFillInIntent(R.id.day, Intent()) // between the lessons
    row.removeAllViews(R.id.day_hours)
    row.removeAllViews(R.id.day_lessons)

    // Whole hours around the lessons.
    val dayStart = Dates.startOf(day!!.date)
    val firstHour = hourOf(lessons.minOf { it.start })
    val lastHour = hourOf(lessons.maxOf { it.end } - 1) + 1
    for (hour in firstHour until lastHour) {
      val line = RemoteViews(context.packageName, R.layout.widget_hour)
      line.setTextViewText(R.id.hour_text, "%02d:00".format(hour))
      line.setTextColor(R.id.hour_text, colors.muted)
      line.setInt(R.id.hour_text, "setBackgroundColor", colors.gutter)
      line.setInt(R.id.hour_line, "setBackgroundColor", colors.gridLine)
      row.addView(R.id.day_hours, line)
    }

    val top = at(dayStart, firstHour)
    var y = 0
    for (cluster in lessons.groupBy { it.cluster }.toSortedMap().values) {
      val start = cluster.minOf { it.start }
      row.addView(R.id.day_lessons, gap(px(start - top) - y))
      val lanes = RemoteViews(context.packageName, R.layout.widget_cluster)
      lanes.removeAllViews(R.id.cluster)
      for (lane in 0 until cluster.first().lanes) {
        val column = RemoteViews(context.packageName, R.layout.widget_lane)
        column.removeAllViews(R.id.lane)
        var laneY = px(start - top)
        for (lesson in cluster.filter { it.lane == lane }) {
          column.addView(R.id.lane, gap(px(lesson.start - top) - laneY))
          column.addView(R.id.lane, block(lesson))
          laneY = px(lesson.end - top)
        }
        lanes.addView(R.id.cluster, column)
      }
      row.addView(R.id.day_lessons, lanes)
      y = px(cluster.maxOf { it.end } - top)
    }
    return row
  }

  private fun block(lesson: PlanLesson): RemoteViews {
    val off = lesson.ignored || skipped
    val minutes = (lesson.end - lesson.start) / 60_000
    val block = RemoteViews(
      context.packageName, if (off) R.layout.widget_lesson_off else R.layout.widget_lesson
    )
    if (off) block.setInt(R.id.lesson_title, "setPaintFlags", Paint.STRIKE_THRU_TEXT_FLAG or Paint.ANTI_ALIAS_FLAG)
    block.setInt(R.id.lesson, "setBackgroundResource", if (off) colors.lessonOff else colors.lesson(lesson.kind))
    for (text in listOf(R.id.lesson_time, R.id.lesson_title, R.id.lesson_teachers, R.id.lesson_rooms)) {
      block.setTextColor(text, if (off) colors.textOff else colors.text)
    }
    block.setInt(R.id.lesson, "setMinimumHeight", px(lesson.end - lesson.start))
    block.setTextViewText(R.id.lesson_time, lesson.time)
    block.setTextViewText(R.id.lesson_title, lesson.title)
    block.setTextViewText(R.id.lesson_teachers, lesson.teachers)
    block.setTextViewText(R.id.lesson_rooms, lesson.rooms)
    block.setViewVisibility(R.id.lesson_time, if (minutes < 30) View.GONE else View.VISIBLE)
    block.setViewVisibility(R.id.lesson_bottom, if (minutes < 45) View.GONE else View.VISIBLE)
    // Inside a list Android accepts only one of these. Which one depends on its version.
    block.setOnClickPendingIntent(R.id.lesson, ScheduleWidget.open(context, ScheduleWidget.link(lesson.key)))
    block.setOnClickFillInIntent(R.id.lesson, Intent().setData(ScheduleWidget.link(lesson.key)))
    return block
  }

  private fun gap(height: Int) = RemoteViews(context.packageName, R.layout.widget_gap)
    .apply { setInt(R.id.gap, "setMinimumHeight", height.coerceAtLeast(0)) }

  private fun px(duration: Long): Int =
    (duration / 3_600_000.0 * context.resources.getDimension(R.dimen.widget_hour)).toInt()

  private fun hourOf(time: Long) = Calendar.getInstance().apply { timeInMillis = time }.get(Calendar.HOUR_OF_DAY)

  private fun at(dayStart: Long, hour: Int) = Calendar.getInstance().apply {
    timeInMillis = dayStart
    set(Calendar.HOUR_OF_DAY, hour)
  }.timeInMillis

  override fun getLoadingView(): RemoteViews? = null
  override fun getViewTypeCount() = 1
  override fun getItemId(position: Int) = position.toLong()
  override fun hasStableIds() = true
  override fun onCreate() = Unit
  override fun onDestroy() = Unit
}
