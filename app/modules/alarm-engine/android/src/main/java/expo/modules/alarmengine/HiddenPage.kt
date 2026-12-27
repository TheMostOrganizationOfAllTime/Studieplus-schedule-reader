package expo.modules.alarmengine

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * A web page without a screen, for logging in while the app is closed.
 * The same job as UniloginHost.tsx does while it is open. Main thread only.
 */
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
class HiddenPage(
  context: Context,
  beforeScript: String?,
  script: String?,
  private val domains: List<String>,
  private val onMessage: (String) -> Unit,
  private val onFailed: () -> Unit
) {
  private val view = WebView(context)

  init {
    view.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      cacheMode = WebSettings.LOAD_NO_CACHE
    }
    CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
    view.addJavascriptInterface(Bridge(), "ReactNativeWebView")

    val early = beforeScript != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
    if (early) WebViewCompat.addDocumentStartJavaScript(view, beforeScript!!, setOf("*"))

    view.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (isAllowed(request.url)) return false
        if (request.isForMainFrame) onFailed()
        return true
      }

      override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        if (beforeScript != null && !early) view.evaluateJavascript(beforeScript, null)
      }

      override fun onPageFinished(view: WebView, url: String?) {
        if (script != null) view.evaluateJavascript(script, null)
      }

      override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) onFailed()
      }

      override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame && response.statusCode >= 500) onFailed()
      }
    }

    // The login script only clicks what is visible, so the page needs a size.
    val density = context.resources.displayMetrics.density
    val width = (360 * density).toInt()
    val height = (640 * density).toInt()
    view.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY)
    )
    view.layout(0, 0, width, height)
  }

  fun load(uri: String) = view.loadUrl(uri, mapOf("Cache-Control" to "no-cache"))

  fun close() {
    view.stopLoading()
    view.destroy()
  }

  /** The password is typed into these pages, so nothing else may be opened. */
  private fun isAllowed(url: Uri): Boolean {
    val host = url.host ?: return false
    return url.scheme == "https" && domains.any { host == it || host.endsWith(".$it") }
  }

  private inner class Bridge {
    @JavascriptInterface
    fun postMessage(data: String) = onMessage(data)
  }
}
