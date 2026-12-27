package expo.modules.alarmengine

/** What the widgets are drawn with. The same colors as src/components/colors.ts. */
class WidgetColors private constructor(
  val background: Int,
  val header: Int,
  val headerOff: Int,
  val skipOn: Int,
  val skipOff: Int,
  val homework: Int,
  val note: Int,
  val plain: Int,
  val lessonOff: Int,
  val text: Int,
  val textOff: Int,
  val muted: Int,
  val gutter: Int,
  val gridLine: Int
) {
  fun lesson(kind: String?): Int = when (kind) {
    "homework" -> homework
    "note" -> note
    else -> plain
  }

  companion object {
    fun of(plan: Plan) = if (plan.dark) DARK else LIGHT

    val LIGHT = WidgetColors(
      R.drawable.widget_background, R.drawable.widget_header, R.drawable.widget_header_off,
      R.drawable.widget_skip_on, R.drawable.widget_skip_off,
      R.drawable.lesson_homework, R.drawable.lesson_note, R.drawable.lesson_plain, R.drawable.lesson_off,
      text = 0xFF333333.toInt(), textOff = 0xFF7A8590.toInt(), muted = 0xFF5B6B7A.toInt(),
      gutter = 0xFFECF2F7.toInt(), gridLine = 0xFFA0C8E2.toInt()
    )
    private val DARK = WidgetColors(
      R.drawable.widget_background_dark, R.drawable.widget_header_dark, R.drawable.widget_header_off_dark,
      R.drawable.widget_skip_on_dark, R.drawable.widget_skip_off_dark,
      R.drawable.lesson_homework_dark, R.drawable.lesson_note_dark, R.drawable.lesson_plain_dark, R.drawable.lesson_off_dark,
      text = 0xFFE8EDF1.toInt(), textOff = 0xFF8A98A5.toInt(), muted = 0xFF9AABBA.toInt(),
      gutter = 0xFF212E39.toInt(), gridLine = 0xFF2F4658.toInt()
    )
  }
}
