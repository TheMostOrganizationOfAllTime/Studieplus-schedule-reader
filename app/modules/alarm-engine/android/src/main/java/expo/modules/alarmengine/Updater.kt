package expo.modules.alarmengine

import android.app.ActivityManager
import android.app.DownloadManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.util.Log
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

/**
 * Downloads a new version of the app from GitHub and installs it. Android only accepts one that is signed with the same
 * key as this app, so nobody else can get something installed this way.
 */
object Updater {
  /** Where every version comes from. */
  private const val SOURCE = "https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader/releases/download/"
  /** The app is closed while it is replaced, so an update that nobody is waiting for stays away from the alarm. */
  private const val AWAY_FROM_ALARM = 60 * 60_000L

  enum class Failure { DOWNLOAD, INSTALL, OTHER_KEY, SPACE, BLOCKED }

  fun isAllowed(context: Context): Boolean =
    Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

  /** `automatic`: nobody asked for it right now. */
  fun start(context: Context, url: String, version: String, automatic: Boolean, wifiOnly: Boolean) {
    require(url.startsWith(SOURCE) && version.matches(Regex("""\d+(\.\d+)*"""))) { "Not a version of this app: $url" }
    val store = Store(context)
    val known = store.update
    if (known?.version == version) {
      // Trying the same again doesn't help against these.
      if (automatic && known.failure != null && known.failure != Failure.DOWNLOAD) return
      when (status(context, known)?.state) {
        DownloadManager.STATUS_SUCCESSFUL -> {
          store.update = known.copy(automatic = automatic, failure = null)
          return install(context)
        }
        // The one that is waiting for Wi-Fi is started again if the user doesn't want to wait.
        DownloadManager.STATUS_PENDING, DownloadManager.STATUS_RUNNING, DownloadManager.STATUS_PAUSED ->
          if (automatic || !known.automatic) return
      }
    }
    clear(context)
    val request = DownloadManager.Request(Uri.parse(url))
      .setTitle(context.applicationInfo.loadLabel(context.packageManager))
      .setMimeType("application/vnd.android.package-archive")
      .setDestinationInExternalFilesDir(context, null, FILE)
      .setAllowedOverMetered(!wifiOnly)
      .setAllowedOverRoaming(!automatic)
    store.update = Update(version, manager(context).enqueue(request), automatic, null)
  }

  /** What to show in the app, or null if nothing is going on. */
  fun progress(context: Context): Map<String, Any?>? {
    val update = Store(context).update ?: return null
    val status = status(context, update)
    val failure = update.failure
      ?: Failure.DOWNLOAD.takeIf { status == null || status.state == DownloadManager.STATUS_FAILED }
    return mapOf(
      "version" to update.version,
      "automatic" to update.automatic,
      "downloaded" to (status?.state == DownloadManager.STATUS_SUCCESSFUL),
      "waiting" to (status?.state == DownloadManager.STATUS_PENDING || status?.state == DownloadManager.STATUS_PAUSED),
      "part" to (status?.part ?: 0.0),
      "failure" to failure?.name
    )
  }

  /** Called when a download has ended, well or not. */
  fun downloaded(context: Context, id: Long) {
    val update = Store(context).update ?: return
    if (update.download == id && status(context, update)?.state == DownloadManager.STATUS_SUCCESSFUL) install(context)
  }

  /** Whether the app can be closed without anyone noticing. */
  fun isGoodMoment(context: Context, now: Long): Boolean {
    val store = Store(context)
    val plan = store.plan
    val process = ActivityManager.RunningAppProcessInfo().also(ActivityManager::getMyMemoryState)
    return process.importance > ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND &&
      !AlarmService.ringing && store.snoozeUntil == 0L && Scheduler.pastWake(store, plan, now) == null &&
      plan.wakes.none { it.at in now..now + AWAY_FROM_ALARM }
  }

  private fun install(context: Context) {
    val update = Store(context).update ?: return
    // Otherwise the next check of the schedule tries again.
    if (update.automatic && !isGoodMoment(context, Clock.now())) return
    try {
      val file = file(context)
      val installer = context.packageManager.packageInstaller
      val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
        setAppPackageName(context.packageName)
        setSize(file.length())
        // An app may replace itself without Android asking first. Older versions of Android always ask.
        if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
      val id = installer.createSession(params)
      installer.openSession(id).use { session ->
        session.openWrite("app", 0, file.length()).use { out ->
          file.inputStream().use { it.copyTo(out) }
          session.fsync(out)
        }
        // Android adds the result to it, so it has to be mutable.
        val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        val result = PendingIntent.getBroadcast(
          context, id, Intent(context, InstallReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or mutable
        )
        session.commit(result.intentSender)
      }
    } catch (e: IOException) {
      failed(context, Failure.INSTALL, e)
    } catch (e: RuntimeException) {
      failed(context, Failure.INSTALL, e)
    }
  }

  /** What Android says about the installation. When it went well, the app is usually already closed. */
  fun installed(context: Context, intent: Intent) {
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        @Suppress("DEPRECATION")
        val question = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
        question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val update = Store(context).update ?: return
        // Android doesn't let an app open anything from the background.
        if (update.automatic) Notifications.showUpdate(context, R.string.update_ready, update.version, question)
        else context.startActivity(question)
      }
      PackageInstaller.STATUS_SUCCESS -> Unit
      // The user said no when Android asked.
      PackageInstaller.STATUS_FAILURE_ABORTED -> if (Store(context).update?.automatic == false) clear(context)
      PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
        failed(context, Failure.OTHER_KEY, message)
      PackageInstaller.STATUS_FAILURE_STORAGE -> failed(context, Failure.SPACE, message)
      PackageInstaller.STATUS_FAILURE_BLOCKED -> failed(context, Failure.BLOCKED, message)
      else -> failed(context, Failure.INSTALL, message)
    }
  }

  /** This is the new version, running for the first time. */
  fun replaced(context: Context) {
    val update = Store(context).update ?: return
    val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
    if (version == update.version) Notifications.showUpdate(context, R.string.updated, version, null)
    clear(context)
  }

  fun clear(context: Context) {
    val store = Store(context)
    store.update?.let { manager(context).remove(it.download) }
    store.update = null
    file(context).delete()
  }

  private fun failed(context: Context, failure: Failure, reason: Any?) {
    Log.w(Scheduler.TAG, "The update failed: $failure, $reason")
    val store = Store(context)
    store.update = store.update?.copy(failure = failure)
  }

  // ───────────────────────── the download ─────────────────────────

  private const val FILE = "update.apk"

  private class Status(val state: Int, val part: Double)

  private fun file(context: Context) = File(context.getExternalFilesDir(null), FILE)

  private fun manager(context: Context) = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager

  /** Null if the user removed the download. */
  private fun status(context: Context, update: Update): Status? =
    manager(context).query(DownloadManager.Query().setFilterById(update.download))?.use {
      if (!it.moveToFirst()) return null
      val state = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
      val total = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
      val done = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
      if (state == DownloadManager.STATUS_SUCCESSFUL && !file(context).exists()) null
      else Status(state, if (total > 0) done.toDouble() / total else 0.0)
    }
}

/** A version that is being downloaded or installed. */
data class Update(val version: String, val download: Long, val automatic: Boolean, val failure: Updater.Failure?)

/** Any app can send this, so it only makes the app look at its own download. */
class DownloadReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
    val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1)
    val pending = goAsync()
    thread {
      try {
        Updater.downloaded(context, id)
      } finally {
        pending.finish()
      }
    }
  }
}

/** Not for other apps: what it gets can open a screen. */
class InstallReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Updater.installed(context, intent)
}
