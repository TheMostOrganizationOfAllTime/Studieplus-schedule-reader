package expo.modules.alarmengine

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView

/** The screen shown over the lock screen while the alarm rings. */
class AlarmActivity : Activity() {
  override fun attachBaseContext(context: Context) = super.attachBaseContext(context.inAppLanguage())

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    showOverLockScreen()
    setContentView(R.layout.alarm_screen)

    val plan = Store(this).plan
    val now = Clock.now()
    val wake = plan.wakes.firstOrNull { it.date == Dates.key(now) }
    findViewById<TextView>(R.id.alarm_date).text = Dates.label(this, Dates.key(now))
    val lesson = findViewById<View>(R.id.alarm_lesson)
    if (wake == null) {
      lesson.visibility = View.GONE
    } else {
      findViewById<TextView>(R.id.alarm_lesson_title).text = wake.title
      findViewById<TextView>(R.id.alarm_lesson_text).text = wake.text
      val kind = plan.days.firstOrNull { it.date == wake.date }
        ?.lessons?.firstOrNull { it.start == wake.lessonStart && !it.ignored }?.kind
      lesson.setBackgroundResource(ScheduleWidget.background(kind))
    }

    findViewById<Button>(R.id.alarm_stop).setOnClickListener { startService(AlarmService.stopIntent(this)) }
    findViewById<Button>(R.id.alarm_snooze).apply {
      text = getString(R.string.snooze_minutes, plan.alarm.snoozeMinutes)
      visibility = if (plan.alarm.snoozeMinutes > 0) View.VISIBLE else View.GONE
      setOnClickListener { startService(AlarmService.snoozeIntent(this@AlarmActivity)) }
    }
  }

  override fun onStart() {
    super.onStart()
    if (!AlarmService.ringing) return finish()
    AlarmService.onStopped = { finish() }
  }

  override fun onDestroy() {
    AlarmService.onStopped = null
    super.onDestroy()
  }

  @Suppress("DEPRECATION")
  private fun showOverLockScreen() {
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
  }
}
