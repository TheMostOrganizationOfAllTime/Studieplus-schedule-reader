package expo.modules.alarmengine

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

object Notifications {
  const val RING_ID = 1
  const val CHECK_ID = 2
  const val SNOOZE_ID = 3
  private const val UPDATE_ID = 4
  const val RING_CHANNEL = "alarm"
  const val CHECK_CHANNEL = "checks"
  const val SNOOZE_CHANNEL = "snoozed"
  private const val UPDATE_CHANNEL = "updates"

  private const val EXTRA_NOTIFICATION = "notification"
  private const val SILENT = "-silent"
  private const val SOUND = "-sound"

  /** What a channel is called in the phone's settings. */
  private fun nameOf(context: Context, channel: String): String? {
    val texts = context.inAppLanguage()
    val name = when (channel.removeSuffix(SILENT).removeSuffix(SOUND)) {
      RING_CHANNEL -> R.string.alarm
      CHECK_CHANNEL -> R.string.channel_checks
      SNOOZE_CHANNEL -> R.string.channel_snoozed
      UPDATE_CHANNEL -> R.string.channel_updates
      "homework" -> R.string.channel_homework
      "morning" -> R.string.channel_morning
      "problems" -> R.string.channel_problems
      "deadlines" -> R.string.channel_deadlines
      "invitations" -> R.string.channel_invitations
      "evaluations" -> R.string.channel_evaluations
      else -> return null
    }
    return if (channel.endsWith(SOUND)) texts.getString(R.string.channel_with_sound, texts.getString(name))
    else texts.getString(name)
  }

  /** After the language was changed. */
  fun renameChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java)
    for (channel in manager.notificationChannels) {
      channel.name = nameOf(context, channel.id) ?: continue
      manager.createNotificationChannel(channel)
    }
  }

  /** Shows one of the notifications that can be configured in the app. `loud`: also with sound if it is set to silent. */
  fun show(context: Context, plan: Plan, kind: String, title: String, text: String, loud: Boolean = false) {
    if (plan.isEnabled(kind)) notify(context, kind, build(context, plan, kind, title, text, link = null, loud))
  }

  /** The channel of a kind of notification with the chosen sound. Creates it if necessary. */
  fun channelFor(context: Context, plan: Plan, kind: String, loud: Boolean = false): String {
    val silent = plan.isSilent(kind) && !loud
    // The sound of a channel can't be changed afterwards, so there is one with and one without.
    val channel = kind + if (silent) SILENT else SOUND
    createChannel(
      context, channel, if (silent) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT
    )
    return channel
  }

  /** What a tap on a notification does: open the app, or something in it. See App.tsx for the links. */
  fun open(context: Context, link: String?): PendingIntent {
    val app = Scheduler.openApp(context)
    val intent = if (link == null) app
    else Intent(Intent.ACTION_VIEW, Uri.parse(link)).setComponent(app.component).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun build(
    context: Context, plan: Plan, kind: String, title: String, text: String, link: String?, loud: Boolean = false
  ) =
    NotificationCompat.Builder(context, channelFor(context, plan, kind, loud))
      .setSmallIcon(R.drawable.engine_alarm)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(open(context, link))
      .setAutoCancel(true)
      .setSilent(plan.isSilent(kind) && !loud)

  @SuppressLint("MissingPermission") // without the permission Android just drops it
  private fun notify(context: Context, tag: String, notification: NotificationCompat.Builder) =
    NotificationManagerCompat.from(context).notify(tag, 0, notification.build())

  /** Shows a Notification from index.ts. */
  fun show(context: Context, plan: Plan, json: String) {
    val o = JSONObject(json)
    val kind = o.getString("kind")
    if (!plan.isEnabled(kind)) return
    val notification = build(context, plan, kind, o.getString("title"), o.getString("text"), o.getString("link"))
    o.optJSONObject("button")?.let {
      val tapped = Intent(context, EngineReceiver::class.java).setAction(Scheduler.BUTTON)
        .setData(Uri.fromParts("notification", o.getString("id"), null)) // or all of them would share one intent
        .putExtra(EXTRA_NOTIFICATION, json)
      notification.addAction(
        0, it.getString("title"),
        PendingIntent.getBroadcast(
          context, 0, tapped, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      )
    }
    notify(context, o.getString("id"), notification)
  }

  fun remove(context: Context, id: String) = NotificationManagerCompat.from(context).cancel(id, 0)

  /** Says that something is happening, and lets JavaScript do it. That then replaces the notification. */
  fun buttonTapped(context: Context, plan: Plan, intent: Intent) {
    val json = intent.getStringExtra(EXTRA_NOTIFICATION) ?: return
    val o = JSONObject(json)
    val button = o.getJSONObject("button")
    if (!ScheduleCheckService.start(context, "button", button.getString("work"))) return
    notify(
      context, o.getString("id"),
      build(context, plan, o.getString("kind"), button.getString("waiting"), o.getString("text"), o.getString("link"))
        .setProgress(0, 0, true)
        .setSilent(true)
    )
  }

  /** Says something about a new version of the app. A tap opens `question`, or the app. */
  @SuppressLint("MissingPermission")
  fun showUpdate(context: Context, title: Int, version: String, question: Intent?) {
    createChannel(context, UPDATE_CHANNEL, NotificationManager.IMPORTANCE_LOW)
    val tapped = if (question == null) open(context, null) else PendingIntent.getActivity(
      context, 1, question, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, UPDATE_CHANNEL)
      .setSmallIcon(R.drawable.engine_alarm)
      .setContentTitle(context.inAppLanguage().getString(title, version))
      .setContentIntent(tapped)
      .setAutoCancel(true)
      .setSilent(true)
      .build()
    NotificationManagerCompat.from(context).notify(UPDATE_ID, notification)
  }

  /** Says when a snoozed alarm rings again, with a button for those who got up in the meantime. */
  @SuppressLint("MissingPermission")
  fun showSnoozed(context: Context, until: Long) {
    createChannel(context, SNOOZE_CHANNEL, NotificationManager.IMPORTANCE_LOW)
    val texts = context.inAppLanguage()
    val turnOff = PendingIntent.getService(
      context, 1, AlarmService.stopIntent(context), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, SNOOZE_CHANNEL)
      .setSmallIcon(R.drawable.engine_alarm)
      .setContentTitle(texts.getString(R.string.snoozed_until, Dates.hhmm(until)))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setSilent(true)
      .addAction(0, texts.getString(R.string.turn_off), turnOff)
      .build()
    NotificationManagerCompat.from(context).notify(SNOOZE_ID, notification)
  }

  fun hideSnoozed(context: Context) = NotificationManagerCompat.from(context).cancel(SNOOZE_ID)

  fun createChannel(context: Context, id: String, importance: Int, withSound: Boolean = true) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(id, nameOf(context, id), importance)
    if (!withSound) channel.setSound(null, null)
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }
}
