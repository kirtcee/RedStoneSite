package com.redstonepizza.kitchen

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.graphics.Bitmap
import android.widget.EditText
import android.widget.FrameLayout
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

// The kitchen screen, full screen, with:
//   - the order sound allowed without tapping "Enable Order Alerts"
//   - the screen kept on
//   - window.RedStoneApp for the kitchen Settings (Bluetooth printing)
// The screen itself is the kitchen website, so website changes show up here
// without a new app.
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    // the page showing now (the saved password is only given to the kitchen site itself)
    @Volatile private var pageUrl: String = ""

    companion object {
        const val DEFAULT_SITE = "https://redstonepizza.net/kitchen"
        private const val REQ_BT = 7
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        web = WebView(this)
        setContentView(FrameLayout(this).apply { addView(web) })
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false // order sound without a tap
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            userAgentString = "$userAgentString RedStoneKitchenApp/${BuildConfigLite.version(this@MainActivity)}"
        }
        web.addJavascriptInterface(Bridge(), "RedStoneApp")
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val url = req.url
                if (url.scheme == "http" || url.scheme == "https") return false
                // tel: (Call button) and other apps' links
                try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: Exception) {}
                return true
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                pageUrl = url ?: ""
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: WebResourceError) {
                if (req.isForMainFrame) showOfflinePage(err.description?.toString() ?: "")
            }
        }

        val site = Prefs.siteUrl(this)
        if (site.isEmpty()) askSiteUrl(first = true) else web.loadUrl(site)

        if (Prefs.printing(this)) {
            askBluetoothPermission()
            PrintService.start(this)
        }
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    // Back button: go back inside the kitchen, never close the app by accident
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack()
    }

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
        }
    }

    // First start (or "Change address" in Settings): which kitchen address to open
    private fun askSiteUrl(first: Boolean) {
        val input = EditText(this).apply {
            setText(Prefs.siteUrl(this@MainActivity).ifEmpty { DEFAULT_SITE })
            setSelection(text.length)
        }
        AlertDialog.Builder(this)
            .setTitle("Kitchen address")
            .setMessage("The kitchen screen's web address, ending in /kitchen. Before launch use the mac-handoff branch link from Vercel; after launch https://redstonepizza.net/kitchen")
            .setView(input)
            .setCancelable(!first)
            .setPositiveButton("Open") { _, _ ->
                var url = input.text.toString().trim()
                if (!url.startsWith("http")) url = "https://$url"
                Prefs.setSiteUrl(this, url)
                web.loadUrl(url)
            }
            .show()
    }

    private fun showOfflinePage(why: String) {
        val html = """
            <html><body style="font-family:sans-serif;background:#2a63d8;color:#fff;text-align:center;padding:60px 20px">
            <h1>Can't reach the kitchen</h1>
            <p style="font-size:20px">Check the wifi. Trying again in 10 seconds.</p>
            <p style="opacity:.7">${why.replace("<", "")}</p>
            <script>setTimeout(function(){ location.replace(${JSONObject.quote(Prefs.siteUrl(this))}); }, 10000);</script>
            </body></html>
        """.trimIndent()
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private fun askBluetoothPermission() {
        val need = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) need += Manifest.permission.BLUETOOTH_CONNECT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) need += Manifest.permission.POST_NOTIFICATIONS
        if (need.isNotEmpty()) requestPermissions(need.toTypedArray(), REQ_BT)
    }

    // window.RedStoneApp, used by the kitchen Settings (components/KitchenSettings.js).
    // Everything returns plain strings (JSON) because that's what a web page can receive.
    inner class Bridge {
        @JavascriptInterface fun version(): String = BuildConfigLite.version(this@MainActivity)

        @JavascriptInterface fun status(): String {
            val c = this@MainActivity
            val pm = getSystemService(POWER_SERVICE) as PowerManager
            return JSONObject()
                .put("printing", Prefs.printing(c))
                .put("printUrlSet", Prefs.printUrl(c).isNotEmpty())
                .put("printerAddress", Prefs.printerAddress(c))
                .put("printerName", Prefs.printerName(c))
                .put("connType", Prefs.connType(c))
                .put("lanIp", Prefs.lanIp(c))
                .put("bluetoothAllowed", StarBluetooth.hasPermission(c))
                .put("batteryUnrestricted", pm.isIgnoringBatteryOptimizations(packageName))
                .put("lastPollMs", Prefs.lastPollMs(c))
                .put("lastPrintMs", Prefs.lastPrintMs(c))
                .put("lastError", Prefs.lastError(c))
                .put("lastErrorMs", Prefs.lastErrorMs(c))
                .put("siteUrl", Prefs.siteUrl(c))
                .put("version", version())
                .toString()
        }

        @JavascriptInterface fun pairedPrinters(): String {
            if (!StarBluetooth.hasPermission(this@MainActivity)) runOnUiThread { askBluetoothPermission() }
            return StarBluetooth.pairedPrinters(this@MainActivity).toString()
        }

        @JavascriptInterface fun choosePrinter(address: String, name: String) {
            Prefs.setPrinter(this@MainActivity, address, name)
        }

        // on = print tickets from this tablet; printUrl = the print queue address
        @JavascriptInterface fun setPrinting(on: Boolean, printUrl: String) {
            val c = this@MainActivity
            if (printUrl.startsWith("https://")) Prefs.setPrintUrl(c, printUrl)
            Prefs.setPrinting(c, on)
            runOnUiThread {
                if (on) {
                    askBluetoothPermission()
                    PrintService.start(c)
                } else {
                    PrintService.stop(c)
                }
            }
        }

        // "bt" or "lan" (+ the printer's IP address for "lan")
        @JavascriptInterface fun setConnection(type: String, ip: String) {
            Prefs.setConnection(this@MainActivity, type, ip)
        }

        @JavascriptInterface fun pokePrinter() = PrintService.pokeNow(this@MainActivity)

        // prints a test straight from the tablet (no internet), to check Bluetooth
        @JavascriptInterface fun bluetoothTest(): String {
            val c = this@MainActivity
            val (type, address) = Prefs.target(c)
            if (address.isEmpty()) return if (type == "lan") "Enter the printer's IP address first." else "Choose a printer first."
            scope.launch(Dispatchers.IO) {
                try {
                    StarBluetooth.printBitmap(c, address, StarBluetooth.testBitmap(), type)
                    Prefs.notePrinted(c)
                    js("window.dispatchEvent(new CustomEvent('redstoneapp', {detail: {test: 'ok'}}))")
                } catch (e: Exception) {
                    val msg = e.message ?: e.javaClass.simpleName
                    Prefs.noteError(c, "Bluetooth test: $msg")
                    js("window.dispatchEvent(new CustomEvent('redstoneapp', {detail: {test: ${JSONObject.quote(msg)}}}))")
                }
            }
            return "started"
        }

        @SuppressLint("BatteryLife")
        @JavascriptInterface fun askBatteryUnrestricted() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                }
            }
        }

        // Saved kitchen password (kitchen-login page). Only for pages on the
        // same https site as the kitchen address set in this app.
        private fun onKitchenSite(): Boolean {
            val page = Uri.parse(pageUrl)
            val site = Uri.parse(Prefs.siteUrl(this@MainActivity))
            return page.scheme == "https" && !page.host.isNullOrEmpty() && page.host == site.host
        }

        @JavascriptInterface fun savedLogin(): String =
            if (onKitchenSite()) SavedLogin.load(this@MainActivity) else ""

        @JavascriptInterface fun hasSavedLogin(): Boolean = SavedLogin.has(this@MainActivity)

        @JavascriptInterface fun saveLogin(password: String) {
            if (onKitchenSite()) SavedLogin.save(this@MainActivity, password)
        }

        @JavascriptInterface fun forgetLogin() = SavedLogin.forget(this@MainActivity)

        @JavascriptInterface fun changeSiteUrl() = runOnUiThread { askSiteUrl(first = false) }

        @JavascriptInterface fun reload() = runOnUiThread { web.reload() }
    }

    private fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }
}

// version name without needing generated BuildConfig
object BuildConfigLite {
    fun version(a: android.content.Context): String = try {
        a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: "?"
    } catch (_: Exception) {
        "?"
    }
}
