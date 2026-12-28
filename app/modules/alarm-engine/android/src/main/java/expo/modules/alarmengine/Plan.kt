package expo.modules.alarmengine

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

// What src/lib/sync.ts decided. Times are epoch milliseconds, dates look like "2026-12-09".

class Wake(
  val date: String,
  val at: Long,
  val lessonStart: Long,
  val day: String,
  val title: String,
  val text: String
)

class Homework(val at: Long, val title: String, val text: String)

class Deadline(
  val key: String, val from: Long, val deadline: Long, val title: String, val text: String, val link: String
)

class Check(val at: Long, val reason: String, val date: String?)

class PlanLesson(
  val key: String,
  val start: Long,
  val end: Long,
  val time: String,
  val title: String,
  val teachers: String,
  val rooms: String,
  val kind: String,
  val ignored: Boolean,
  val cluster: Int,
  val lane: Int,
  val lanes: Int
)

class PlanDay(val date: String, val label: String, val known: Boolean, val lessons: List<PlanLesson>)

class AlarmSettings(
  val sound: String?,
  val vibrate: Boolean,
  val fadeInSeconds: Int,
  val snoozeMinutes: Int,
  val ringMinutes: Int,
  val volumePercent: Int?
)

/** When the "not coming" widget opens the app instead of doing it itself. */
class Absence(
  /** The user wants to choose a reason first. */
  val ask: Boolean,
  /** The day that has a reason in Studie+, which only the app can take back. */
  val registered: String?
)

class Plan(
  val language: String,
  /** For the widgets. */
  val dark: Boolean,
  val wakes: List<Wake>,
  val homework: List<Homework>,
  val deadlines: List<Deadline>,
  val checks: List<Check>,
  val days: List<PlanDay>,
  val alarm: AlarmSettings,
  val absence: Absence,
  private val channels: JSONObject
) {
  fun isEnabled(channel: String) = channels.optJSONObject(channel)?.optBoolean("enabled") ?: false
  fun isSilent(channel: String) = channels.optJSONObject(channel)?.optBoolean("silent") ?: true

  companion object {
    val EMPTY = parse("{}")

    fun parse(json: String): Plan {
      val o = JSONObject(json)
      val alarm = o.optJSONObject("alarm") ?: JSONObject()
      return Plan(
        language = o.optString("language", "en"),
        dark = o.optBoolean("dark"),
        wakes = o.list("wakes") {
          Wake(
            it.getString("date"), it.getLong("at"), it.getLong("lessonStart"),
            it.getString("day"), it.getString("title"), it.getString("text")
          )
        },
        homework = o.list("homework") { Homework(it.getLong("at"), it.getString("title"), it.getString("text")) },
        deadlines = o.list("deadlines") {
          Deadline(
            it.getString("key"), it.getLong("from"), it.getLong("deadline"),
            it.getString("title"), it.getString("text"), it.getString("link")
          )
        },
        checks = o.list("checks") { Check(it.getLong("at"), it.getString("reason"), it.stringOrNull("date")) },
        days = o.list("days") { day ->
          PlanDay(
            day.getString("date"), day.getString("label"), day.getBoolean("known"),
            day.list("lessons") {
              PlanLesson(
                it.getString("key"), it.getLong("start"), it.getLong("end"), it.getString("time"),
                it.getString("title"), it.getString("teachers"), it.getString("rooms"), it.getString("kind"),
                !it.isNull("ignored"), it.getInt("cluster"), it.getInt("lane"), it.getInt("lanes")
              )
            }
          )
        },
        alarm = AlarmSettings(
          sound = alarm.optJSONObject("sound")?.stringOrNull("uri"),
          vibrate = alarm.optBoolean("vibrate", true),
          fadeInSeconds = alarm.optInt("fadeIn", 30),
          snoozeMinutes = alarm.optInt("snooze", 9),
          ringMinutes = alarm.optInt("ringFor", 10).coerceAtLeast(1),
          volumePercent = if (alarm.isNull("volume")) null else alarm.optInt("volume")
        ),
        absence = (o.optJSONObject("absence") ?: JSONObject()).let {
          Absence(it.optBoolean("ask"), it.stringOrNull("registered"))
        },
        channels = o.optJSONObject("channels") ?: JSONObject()
      )
    }

    private fun JSONObject.stringOrNull(key: String) = if (isNull(key)) null else getString(key)

    private fun <T> JSONObject.list(key: String, read: (JSONObject) -> T): List<T> {
      val array = optJSONArray(key) ?: JSONArray()
      return List(array.length()) { read(array.getJSONObject(it)) }
    }
  }
}

/** What has to survive restarts. Device protected storage can be read before the first unlock after a restart. */
class Store(context: Context) {
  private val prefs: SharedPreferences =
    context.createDeviceProtectedStorageContext().getSharedPreferences("alarm-engine", Context.MODE_PRIVATE)

  val plan: Plan
    get() = try {
      Plan.parse(prefs.getString("plan", null) ?: "{}")
    } catch (e: org.json.JSONException) {
      Plan.EMPTY
    }

  // commit() rather than apply(): the process can be killed right after an alarm has been handled.
  fun savePlan(json: String) = put("plan", json)

  /** The day the user isn't coming. */
  var skipDate: String?
    get() = prefs.getString("skipDate", null)
    set(value) = put("skipDate", value)

  /** The last day whose alarm has rung or was skipped. A day never rings twice. */
  var handledDate: String?
    get() = prefs.getString("handledDate", null)
    set(value) = put("handledDate", value)

  /** A day whose alarm time was already in the past when the user changed something. They are awake. */
  var quietDate: String?
    get() = prefs.getString("quietDate", null)
    set(value) = put("quietDate", value)

  /** When a snoozed alarm rings again, or one that is cut off while it rings. 0 = neither. */
  var snoozeUntil: Long
    get() = prefs.getLong("snoozeUntil", 0)
    set(value) {
      prefs.edit().putLong("snoozeUntil", value).commit()
    }

  /** Keys of the countdowns that are due and have been shown before, so they don't make a sound again. */
  var shownDeadlines: Set<String>
    get() = prefs.getStringSet("shownDeadlines", null).orEmpty()
    set(value) = putSet("shownDeadlines", value)

  /** Keys of the countdowns that the user swiped away. */
  var dismissedDeadlines: Set<String>
    get() = prefs.getStringSet("dismissedDeadlines", null).orEmpty()
    set(value) = putSet("dismissedDeadlines", value)

  /** The new version of the app that is on its way. */
  var update: Update?
    get() = prefs.getString("updateVersion", null)?.let { version ->
      Update(
        version, prefs.getLong("updateDownload", -1), prefs.getBoolean("updateAutomatic", false),
        prefs.getString("updateFailure", null)?.let(Updater.Failure::valueOf)
      )
    }
    set(value) {
      prefs.edit()
        .putString("updateVersion", value?.version)
        .putLong("updateDownload", value?.download ?: -1)
        .putBoolean("updateAutomatic", value?.automatic ?: false)
        .putString("updateFailure", value?.failure?.name)
        .commit()
    }

  /** The day a schedule widget has been moved to, or null for the default one. */
  fun widgetDate(id: Int): String? = prefs.getString("widget-$id", null)
  fun setWidgetDate(id: Int, date: String?) = put("widget-$id", date)

  private fun putSet(key: String, value: Set<String>) {
    if (value != prefs.getStringSet(key, null).orEmpty()) prefs.edit().putStringSet(key, value.toSet()).commit()
  }

  private fun put(key: String, value: String?) {
    prefs.edit().putString(key, value).commit()
  }
}

object Clock {
  /** Replaced in the tests. */
  internal var now: () -> Long = System::currentTimeMillis
}

object Dates {
  private fun format() = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT)

  fun key(time: Long): String = format().format(Date(time))

  fun startOf(date: String): Long = format().parse(date)!!.time

  fun plusDays(date: String, days: Int): String {
    val c = Calendar.getInstance()
    c.timeInMillis = startOf(date)
    c.add(Calendar.DAY_OF_MONTH, days)
    return key(c.timeInMillis)
  }

  fun hhmm(time: Long): String = SimpleDateFormat("HH:mm", Locale.ROOT).format(Date(time))

  /** "Wed 9 Dec", in the language of `texts`. */
  fun label(texts: Context, date: String): String =
    SimpleDateFormat(texts.getString(R.string.day_format), texts.resources.configuration.locales[0])
      .format(Date(startOf(date)))
}
