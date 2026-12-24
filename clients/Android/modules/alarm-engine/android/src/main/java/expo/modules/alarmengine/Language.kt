package expo.modules.alarmengine

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/** Gives texts in the language chosen in the app, which can be another one than the phone's. */
fun Context.inAppLanguage(): Context {
  val config = Configuration(resources.configuration)
  config.setLocale(Locale.forLanguageTag(Store(this).plan.language))
  return createConfigurationContext(config)
}
