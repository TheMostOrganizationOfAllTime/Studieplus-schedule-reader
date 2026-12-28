package expo.modules.alarmengine

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Resources
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

/** The JavaScript side of the engine, see index.ts for what each function does. */
class AlarmEngineModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private var soundPicked: Promise? = null
  private var page: HiddenPage? = null

  override fun definition() = ModuleDefinition {
    Name("AlarmEngine")
    Events("onStateChange", "onPageMessage", "onPageFailed")

    OnCreate { instance = WeakReference(this@AlarmEngineModule) }

    Function("phoneLanguage") { Resources.getSystem().configuration.locales[0].language }

    Function("setPlan") { json: String, background: Boolean -> setPlan(json, background) }

    Function("getState") {
      val store = Store(context)
      mapOf(
        "skipDate" to store.skipDate,
        "nextWake" to Scheduler.nextWake(store, store.plan, Clock.now())?.let {
          mapOf("date" to it.date, "at" to it.at.toDouble(), "day" to it.day, "title" to it.title, "text" to it.text)
        }
      )
    }

    Function("setSkipping") { skip: Boolean -> Scheduler.setSkipping(context, skip) }

    Function("testAlarm") { AlarmService.ring(context) }

    AsyncFunction("pickSound") { current: String?, promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val default = Settings.System.DEFAULT_ALARM_ALERT_URI
      val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, context.inAppLanguage().getString(R.string.alarm_sound))
        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, default)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, current?.let(Uri::parse) ?: default)
      soundPicked?.resolve(null)
      soundPicked = promise
      activity.startActivityForResult(intent, PICK_SOUND)
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, result ->
      if (result.requestCode != PICK_SOUND) return@OnActivityResult
      val promise = soundPicked ?: return@OnActivityResult
      soundPicked = null
      @Suppress("DEPRECATION")
      val uri = result.data?.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
      if (result.resultCode != Activity.RESULT_OK || uri == null) return@OnActivityResult promise.resolve(null)
      promise.resolve(
        mapOf(
          "uri" to uri.toString(),
          "title" to (RingtoneManager.getRingtone(context, uri)?.getTitle(context)
            ?: context.inAppLanguage().getString(R.string.chosen_sound))
        )
      )
    }

    Function("getReadiness") {
      mapOf(
        "exactAlarms" to (Build.VERSION.SDK_INT < 31 || alarms().canScheduleExactAlarms()),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 ||
          context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()),
        "background" to (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
          .isIgnoringBatteryOptimizations(context.packageName),
        "notifications" to (NotificationManagerCompat.from(context).areNotificationsEnabled() && hasPermission())
      )
    }

    Function("openSettings") { page: String -> openSettings(page) }

    Function("addWidget") { widget: String ->
      val manager = AppWidgetManager.getInstance(context)
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !manager.isRequestPinAppWidgetSupported) return@Function false
      val provider = if (widget == "skip") SkipWidget::class.java else ScheduleWidget::class.java
      manager.requestPinAppWidget(ComponentName(context, provider), null, null)
    }

    Function("notifyProblem") { title: String, text: String, loud: Boolean ->
      Notifications.show(context, Store(context).plan, "problems", title, text, loud)
    }

    Function("canUpdate") { Updater.isAllowed(context) }

    AsyncFunction("startUpdate") { url: String, version: String, automatic: Boolean, wifiOnly: Boolean ->
      Updater.start(context, url, version, automatic, wifiOnly)
    }

    Function("getUpdate") { Updater.progress(context) }

    Function("notify") { json: String -> Notifications.show(context, Store(context).plan, json) }

    Function("removeNotification") { id: String -> Notifications.remove(context, id) }

    AsyncFunction("openHiddenPage") { uri: String, beforeScript: String?, script: String?, domains: List<String> ->
      page?.close()
      page = HiddenPage(
        context, beforeScript, script, domains,
        onMessage = { sendEvent("onPageMessage", mapOf("data" to it)) },
        onFailed = { sendEvent("onPageFailed", emptyMap<String, Any>()) }
      ).also { it.load(uri) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("closeHiddenPage") {
      page?.close()
      page = null
    }.runOnQueue(Queues.MAIN)
  }

  private fun setPlan(json: String, background: Boolean) = setPlan(context, json, background)

  private fun alarms() = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  private fun hasPermission() = Build.VERSION.SDK_INT < 33 ||
    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  private fun openSettings(page: String) {
    val app = Uri.parse("package:${context.packageName}")
    val intent = when {
      page == "exactAlarms" && Build.VERSION.SDK_INT >= 31 ->
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app)
      page == "fullScreen" && Build.VERSION.SDK_INT >= 34 ->
        Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app)
      page == "updates" && Build.VERSION.SDK_INT >= 26 -> Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, app)
      page == "background" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app)
      page == "notifications" && Build.VERSION.SDK_INT >= 26 ->
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
    }
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: android.content.ActivityNotFoundException) {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
  }

  companion object {
    private const val PICK_SOUND = 7301
    private var instance: WeakReference<AlarmEngineModule>? = null

    internal fun setPlan(context: Context, json: String, background: Boolean) {
      val store = Store(context)
      val now = Clock.now()
      val before = store.plan
      // One that is due right now, or that never rang, would be lost with the old plan.
      val due = Scheduler.missedWake(store, before, now)
      if (due != null && (background || now - due.at < 60_000)) EngineReceiver.ringIfDue(context, store, now)
      store.savePlan(json)
      if (store.plan.language != before.language) Notifications.renameChannels(context)
      // A check just found an earlier lesson, so the alarm should already have rung. Only in the background:
      // someone who is changing their settings is awake.
      val past = Scheduler.pastWake(store, store.plan, now)
      if (past == null || !background) store.quietDate = past?.date
      EngineReceiver.ringIfDue(context, store, now)
      Scheduler.stateChanged(context)
    }

    /** Tells the app, if it is running, that the skipped day or the next alarm changed. */
    fun stateChanged() {
      try {
        instance?.get()?.sendEvent("onStateChange", emptyMap<String, Any>())
      } catch (e: Exception) {
        // The app was just closed. It reads the state when it opens.
      }
    }
  }
}
