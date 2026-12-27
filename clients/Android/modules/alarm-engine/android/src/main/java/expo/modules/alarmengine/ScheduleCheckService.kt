package expo.modules.alarmengine

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.UserManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the "ScheduleCheck" task from index.ts without opening the app. A foreground service, or it would get no network at night. */
class ScheduleCheckService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Notifications.createChannel(this, Notifications.CHECK_CHANNEL, NotificationManager.IMPORTANCE_MIN)
    val title = when (intent?.getStringExtra(EXTRA_REASON)) {
      "button" -> R.string.working
      "assignments" -> R.string.checking_assignments
      else -> R.string.checking
    }
    val notification = NotificationCompat.Builder(this, Notifications.CHECK_CHANNEL)
      .setSmallIcon(R.drawable.engine_alarm)
      .setContentTitle(inAppLanguage().getString(title))
      .setSilent(true)
      .build()
    ServiceCompat.startForeground(
      this, Notifications.CHECK_ID, notification,
      if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE else 0
    )
    super.onStartCommand(intent, flags, startId)
    return START_NOT_STICKY
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val data = Bundle().apply {
      putString("reason", intent?.getStringExtra(EXTRA_REASON) ?: "routine")
      intent?.getStringExtra(EXTRA_WORK)?.let { putString("work", it) }
    }
    return HeadlessJsTaskConfig("ScheduleCheck", Arguments.fromBundle(data), TIMEOUT, true)
  }

  // A short service may only run for three minutes. The alarm then keeps the plan it already has.
  override fun onTimeout(startId: Int) = stopSelf()

  companion object {
    private const val EXTRA_REASON = "reason"
    private const val EXTRA_WORK = "work"
    private const val TIMEOUT = 170_000L

    /** `work` belongs to the button of a notification. Returns false if it can't run now. */
    fun start(context: Context, reason: String?, work: String? = null): Boolean {
      // Settings and password can't be read before the first unlock after a restart.
      if (!(context.getSystemService(Context.USER_SERVICE) as UserManager).isUserUnlocked) return false
      try {
        val intent = Intent(context, ScheduleCheckService::class.java).putExtra(EXTRA_REASON, reason)
        if (work != null) intent.putExtra(EXTRA_WORK, work)
        ContextCompat.startForegroundService(context, intent)
        acquireWakeLockNow(context)
        return true
      } catch (e: IllegalStateException) {
        Log.w(Scheduler.TAG, "Android didn't allow a schedule check", e)
        return false
      }
    }
  }
}
