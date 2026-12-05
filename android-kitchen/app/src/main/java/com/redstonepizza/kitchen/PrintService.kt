package com.redstonepizza.kitchen

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.BitmapFactory
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

// Runs in the background (with a small "Printing kitchen tickets" notice)
// while Bluetooth printing is on. Every few seconds it asks the website's
// print queue (pages/api/cloudprnt.js, the same one the printer itself can
// use) "anything to print?"; when there is, it downloads the ticket picture
// and prints it on the Star printer over Bluetooth, then tells the website
// it printed (or why not, so the ticket is tried again).
class PrintService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var loop: Job? = null
    private val poke = Channel<Unit>(Channel.CONFLATED)
    private var wake: PowerManager.WakeLock? = null

    companion object {
        private const val CHANNEL = "printing"
        private const val POLL_MS = 5000L
        private const val TRIES = 3

        fun start(c: Context) {
            val i = Intent(c, PrintService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(i) else c.startService(i)
        }
        fun stop(c: Context) = c.stopService(Intent(c, PrintService::class.java))
        // check the queue now (after Accept / Print / Test Print)
        fun pokeNow(c: Context) {
            if (Prefs.printing(c)) c.startService(Intent(c, PrintService::class.java).setAction("poke"))
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startAsForeground()
        wake = (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RedStoneKitchen:print")
            .apply { setReferenceCounted(false); acquire() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Prefs.printing(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == "poke") poke.trySend(Unit)
        if (loop?.isActive != true) loop = scope.launch { run() }
        return START_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        wake?.release()
        super.onDestroy()
    }

    private fun startAsForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Kitchen printing", NotificationManager.IMPORTANCE_LOW))
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val n: Notification = Notification.Builder(this, CHANNEL)
            .setContentTitle("Red Stone Kitchen")
            .setContentText("Printing kitchen tickets over Bluetooth")
            .setSmallIcon(android.R.drawable.ic_menu_send)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        } else {
            startForeground(1, n)
        }
    }

    private suspend fun run() {
        while (scope.isActive && Prefs.printing(this)) {
            try {
                checkOnce()
            } catch (e: Exception) {
                Prefs.noteError(this, "Can't reach the website: ${e.message ?: e.javaClass.simpleName}")
            }
            withTimeoutOrNull(POLL_MS) { poke.receive() } // wait, unless poked
        }
        stopSelf()
    }

    private fun clientId(): String = "app:" + (Build.MODEL ?: "tablet").replace(Regex("[^A-Za-z0-9 _-]"), "").take(30)

    private fun withParams(base: String, params: Map<String, String>): String {
        val q = params.entries.joinToString("&") { "${it.key}=${URLEncoder.encode(it.value, "UTF-8")}" }
        return base + (if (base.contains("?")) "&" else "?") + q
    }

    private suspend fun checkOnce() {
        val base = Prefs.printUrl(this)
        if (base.isEmpty()) {
            Prefs.noteError(this, "Not set up: turn on Bluetooth printing in the kitchen Settings.")
            return
        }
        // 1. "anything to print?" (and "this tablet is working")
        val body = JSONObject()
            .put("statusCode", "200 OK")
            .put("printerMAC", clientId())
            .put("printingInProgress", false)
            .toString()
        val reply = http("POST", base, body.toByteArray(), "application/json")
        Prefs.notePoll(this)
        if (reply.first != 200) throw Exception("website answered ${reply.first}")
        val json = JSONObject(String(reply.second))
        if (!json.optBoolean("jobReady", false)) return
        val token = json.optString("jobToken", "")

        // 2. get the ticket picture
        val q = mutableMapOf("type" to "image/png", "mac" to clientId())
        if (token.isNotEmpty()) q["token"] = token
        val ticket = http("GET", withParams(base, q), null, null)
        if (ticket.first == 404) return // another printer took it
        if (ticket.first != 200) throw Exception("ticket download answered ${ticket.first}")
        val bitmap = BitmapFactory.decodeByteArray(ticket.second, 0, ticket.second.size)
            ?: throw Exception("the ticket picture couldn't be read")

        // 3. print it (a few tries: DoorDash or Skip may be printing right then)
        val (type, address) = Prefs.target(this)
        var error: String? = if (address.isEmpty()) {
            if (type == "lan") "No printer IP address set" else "No Bluetooth printer chosen"
        } else null
        if (error == null) {
            for (attempt in 1..TRIES) {
                try {
                    StarBluetooth.printBitmap(this, address, bitmap, type)
                    error = null
                    break
                } catch (e: Exception) {
                    error = plainError(e)
                    if (attempt < TRIES) delay(3000L * attempt)
                }
            }
        }

        // 4. tell the website how it went
        val code = if (error == null) "200 OK" else "520 ${error.take(80)}"
        val done = mutableMapOf("code" to code, "mac" to clientId())
        if (token.isNotEmpty()) done["token"] = token
        http("DELETE", withParams(base, done), null, null)
        if (error == null) Prefs.notePrinted(this) else Prefs.noteError(this, "Printer: $error")
    }

    // Star's error, in words staff understand
    private fun plainError(e: Exception): String {
        val name = e.javaClass.simpleName
        val msg = e.message ?: ""
        return when {
            name.contains("InUse") || msg.contains("in use", true) || msg.contains("busy", true) ->
                "Printer busy: another tablet or app (like DoorDash) is holding it."
            name.contains("NotFound") || name.contains("Communication") ->
                "Can't connect to the printer over Bluetooth (busy with another app, off, or out of range). $msg".trim()
            else -> "$name: $msg"
        }
    }

    private fun http(method: String, url: String, body: ByteArray?, type: String?): Pair<Int, ByteArray> {
        val conn = URL(url).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 10000
            conn.readTimeout = 20000
            conn.useCaches = false
            if (body != null) {
                conn.doOutput = true
                if (type != null) conn.setRequestProperty("Content-Type", type)
                conn.outputStream.use { it.write(body) }
            }
            val code = conn.responseCode
            val bytes = try {
                (if (code >= 400) conn.errorStream else conn.inputStream)?.use { it.readBytes() } ?: ByteArray(0)
            } catch (e: Exception) {
                ByteArray(0)
            }
            return code to bytes
        } finally {
            conn.disconnect()
        }
    }
}
