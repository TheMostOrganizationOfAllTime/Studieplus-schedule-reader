package expo.modules.alarmengine

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

object Notifications {
  const val RING_ID = 1
  const val CHECK_ID = 2
  const val SNOOZE_ID = 3
  const val RING_CHANNEL = "alarm"
  const val CHECK_CHANNEL = "checks"
  const val SNOOZE_CHANNEL = "snoozed"

  private const val SILENT = "-silent"
  private const val SOUND = "-sound"

  /** What a channel is called in the phone's settings. */
  private fun nameOf(context: Context, channel: String): String? {
    val texts = context.inAppLanguage()
    val name = when (channel.removeSuffix(SILENT).removeSuffix(SOUND)) {
      RING_CHANNEL -> R.string.alarm
      CHECK_CHANNEL -> R.string.channel_checks
      SNOOZE_CHANNEL -> R.string.channel_snoozed
      "homework" -> R.string.channel_homework
      "morning" -> R.string.channel_morning
      "problems" -> R.string.channel_problems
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

  /** Shows one of the notifications that can be configured in the app. */
  @SuppressLint("MissingPermission") // without the permission Android just drops it
  fun show(context: Context, plan: Plan, kind: String, title: String, text: String) {
    if (!plan.isEnabled(kind)) return
    val silent = plan.isSilent(kind)
    // The sound of a channel can't be changed afterwards, so there is one with and one without.
    val channel = kind + if (silent) SILENT else SOUND
    createChannel(
      context, channel, if (silent) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT
    )
    val open = PendingIntent.getActivity(
      context, 0, Scheduler.openApp(context), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.engine_alarm)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(open)
      .setAutoCancel(true)
      .setSilent(silent)
      .build()
    NotificationManagerCompat.from(context).notify(kind, 0, notification)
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
