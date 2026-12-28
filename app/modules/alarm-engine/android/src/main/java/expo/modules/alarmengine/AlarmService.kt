package expo.modules.alarmengine

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Rings until the user stops or snoozes it. The screen (AlarmActivity) only sends commands to this service. */
class AlarmService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var tone: ToneGenerator? = null
  private var volumeBefore: Int? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private lateinit var settings: AlarmSettings

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        Store(this).snoozeUntil = 0
        Scheduler.reschedule(this)
        stop()
      }
      ACTION_SNOOZE -> snooze()
      else -> ring()
    }
    return START_NOT_STICKY
  }

  private fun ring() {
    settings = Store(this).plan.alarm
    Notifications.hideSnoozed(this)
    ServiceCompat.startForeground(
      this, Notifications.RING_ID, notification(this, settings),
      if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED else 0
    )
    if (ringing) return
    ringing = true

    wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AlarmEngine:ring")
      .apply { acquire(settings.ringMinutes * 60_000L + 10_000L) }
    keepAlive()
    val muted = (getSystemService(AUDIO_SERVICE) as AudioManager).getStreamVolume(AudioManager.STREAM_ALARM) == 0
    (settings.volumePercent ?: VOLUME_IF_MUTED.takeIf { muted })?.let(::overrideVolume)
    startSound()
    if (settings.vibrate) startVibrating()
    handler.postDelayed(::unanswered, settings.ringMinutes * 60_000L)
  }

  /** Rings again soon if the app crashes or the phone restarts while it rings, by snoozing it again and again. */
  private fun keepAlive() {
    val again = Clock.now() + 2 * KEEP_ALIVE
    Store(this).snoozeUntil = again
    Scheduler.setSnooze(this, again)
    handler.postDelayed(::keepAlive, KEEP_ALIVE)
  }

  /** Nobody answered: try again after a snooze, as long as the first lesson hasn't begun. */
  private fun unanswered() {
    val now = Clock.now()
    val lessonStart = Store(this).plan.wakes.firstOrNull { it.date == Dates.key(now) }?.lessonStart ?: 0
    if (settings.snoozeMinutes > 0 && now + settings.snoozeMinutes * 60_000L < lessonStart) return snooze()
    Store(this).snoozeUntil = 0
    Scheduler.reschedule(this)
    stop()
  }

  private fun snooze() {
    val minutes = Store(this).plan.alarm.snoozeMinutes.coerceAtLeast(1)
    Store(this).snoozeUntil = Clock.now() + minutes * 60_000L
    Scheduler.reschedule(this)
    stop()
    Notifications.showSnoozed(this, Store(this).snoozeUntil)
  }

  private fun stop() {
    ringing = false
    Notifications.hideSnoozed(this)
    handler.removeCallbacksAndMessages(null)
    player?.release()
    player = null
    tone?.release()
    tone = null
    vibrator().cancel()
    volumeBefore?.let(::setVolume)
    volumeBefore = null
    wakeLock?.takeIf { it.isHeld }?.release()
    wakeLock = null
    onStopped?.invoke()
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    if (ringing) stop()
    super.onDestroy()
  }

  // ───────────────────────── sound ─────────────────────────

  private fun startSound() {
    val candidates = listOfNotNull(
      settings.sound?.let(Uri::parse),
      RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM),
      Settings.System.DEFAULT_ALARM_ALERT_URI,
      RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_RINGTONE)
    )
    player = candidates.firstNotNullOfOrNull(::play)
    if (player != null) return fadeIn(0)
    beep()
  }

  /** The chosen file may be deleted or still locked after a restart. An ugly sound beats none. */
  private fun beep() {
    try {
      val tone = tone ?: ToneGenerator(AudioManager.STREAM_ALARM, ToneGenerator.MAX_VOLUME).also { tone = it }
      tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD)
      handler.postDelayed(::beep, BEEP_EVERY) // it is only a short tone
    } catch (e: RuntimeException) {
      Log.e(Scheduler.TAG, "No sound could be played", e)
    }
  }

  private fun play(uri: Uri): MediaPlayer? {
    val player = MediaPlayer()
    return try {
      player.setAudioAttributes(ALARM_AUDIO)
      player.setDataSource(this, uri)
      player.isLooping = true
      player.prepare()
      if (settings.fadeInSeconds > 0) player.setVolume(QUIET, QUIET)
      player.start()
      player.setOnErrorListener { _, _, _ ->
        if (tone == null) beep()
        true
      }
      player
    } catch (e: Exception) {
      Log.w(Scheduler.TAG, "Could not play $uri", e)
      player.release()
      null
    }
  }

  private fun fadeIn(elapsed: Long) {
    val total = settings.fadeInSeconds * 1000L
    if (total <= 0) return
    val volume = QUIET + (1 - QUIET) * (elapsed.toFloat() / total).coerceAtMost(1f)
    player?.setVolume(volume, volume)
    if (elapsed < total) handler.postDelayed({ fadeIn(elapsed + FADE_STEP) }, FADE_STEP)
  }

  private fun overrideVolume(percent: Int) {
    val audio = getSystemService(AUDIO_SERVICE) as AudioManager
    volumeBefore = audio.getStreamVolume(AudioManager.STREAM_ALARM)
    val max = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    setVolume((max * percent / 100f).toInt().coerceIn(1, max))
  }

  private fun setVolume(volume: Int) {
    try {
      (getSystemService(AUDIO_SERVICE) as AudioManager).setStreamVolume(AudioManager.STREAM_ALARM, volume, 0)
    } catch (e: SecurityException) {
      Log.w(Scheduler.TAG, "Do Not Disturb doesn't allow changing the volume", e)
    }
  }

  // ───────────────────────── vibration ─────────────────────────

  @Suppress("DEPRECATION")
  private fun vibrator() = getSystemService(VIBRATOR_SERVICE) as Vibrator

  @Suppress("DEPRECATION")
  private fun startVibrating() {
    val pattern = longArrayOf(0, 600, 900)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      vibrator().vibrate(VibrationEffect.createWaveform(pattern, 0), ALARM_AUDIO)
    else
      vibrator().vibrate(pattern, 0, ALARM_AUDIO)
  }

  companion object {
    private const val ACTION_STOP = "stop"
    private const val ACTION_SNOOZE = "snooze"
    private const val QUIET = 0.08f
    private const val FADE_STEP = 500L
    private const val BEEP_EVERY = 1000L
    private const val KEEP_ALIVE = 60_000L
    private const val RETRY = 3000L
    /** Percent, for a phone whose alarm volume is all the way down. */
    private const val VOLUME_IF_MUTED = 50
    private val ALARM_AUDIO = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    var ringing = false
      private set

    /** Lets the alarm screen close itself, however the alarm was stopped. */
    var onStopped: (() -> Unit)? = null

    fun ring(context: Context, retry: Boolean = true) {
      try {
        ContextCompat.startForegroundService(context, Intent(context, AlarmService::class.java))
      } catch (e: IllegalStateException) {
        // Android refuses it to an app in the background, but not right after an alarm. So set one.
        Log.e(Scheduler.TAG, "Could not start ringing", e)
        if (retry) {
          Store(context).snoozeUntil = Clock.now() + RETRY
          Scheduler.setSnooze(context, Clock.now() + RETRY)
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(Notifications.RING_ID, notification(context, Store(context).plan.alarm))
      }
    }

    fun stopIntent(context: Context): Intent = Intent(context, AlarmService::class.java).setAction(ACTION_STOP)
    fun snoozeIntent(context: Context): Intent = Intent(context, AlarmService::class.java).setAction(ACTION_SNOOZE)

    private fun notification(context: Context, settings: AlarmSettings): Notification {
      val texts = context.inAppLanguage()
      Notifications.createChannel(
        context, Notifications.RING_CHANNEL, NotificationManager.IMPORTANCE_HIGH, withSound = false
      )
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      val screen = PendingIntent.getActivity(
        context, 0,
        Intent(context, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags
      )
      val today = Dates.key(Clock.now())
      val wake = Store(context).plan.wakes.firstOrNull { it.date == today }
      return NotificationCompat.Builder(context, Notifications.RING_CHANNEL)
        .setSmallIcon(R.drawable.engine_alarm)
        .setContentTitle(wake?.let { texts.getString(R.string.first_lesson_is, it.title) } ?: texts.getString(R.string.alarm))
        .setContentText(wake?.text)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setOngoing(true)
        .setContentIntent(screen)
        .setFullScreenIntent(screen, true)
        .addAction(0, texts.getString(R.string.stop), PendingIntent.getService(context, 1, stopIntent(context), flags))
        .apply {
          if (settings.snoozeMinutes > 0)
            addAction(0, texts.getString(R.string.snooze), PendingIntent.getService(context, 2, snoozeIntent(context), flags))
        }
        .build()
    }
  }
}
