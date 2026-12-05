package com.redstonepizza.kitchen

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import com.starmicronics.stario10.InterfaceType
import com.starmicronics.stario10.StarConnectionSettings
import com.starmicronics.stario10.StarPrinter
import com.starmicronics.stario10.starxpandcommand.DocumentBuilder
import com.starmicronics.stario10.starxpandcommand.PrinterBuilder
import com.starmicronics.stario10.starxpandcommand.StarXpandCommandBuilder
import com.starmicronics.stario10.starxpandcommand.printer.CutType
import com.starmicronics.stario10.starxpandcommand.printer.ImageParameter
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject

// Printing to the Star printer over Bluetooth with Star's library. It
// connects, prints, and lets go straight away, so DoorDash and Skip can use
// the same printer between our tickets.
object StarBluetooth {
    const val PAPER_DOTS = 576 // 80 mm paper
    private val lock = Mutex() // one ticket at a time

    fun hasPermission(c: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    // Printers already paired in Android's Bluetooth settings, as JSON for the
    // kitchen Settings: [{ name, address }]
    @SuppressLint("MissingPermission")
    fun pairedPrinters(c: Context): JSONArray {
        val out = JSONArray()
        if (!hasPermission(c)) return out
        val adapter = (c.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter ?: return out
        val devices = try { adapter.bondedDevices } catch (e: SecurityException) { emptySet() }
        devices
            .sortedByDescending { (it.name ?: "").let { n -> n.contains("TSP", true) || n.contains("Star", true) } }
            .forEach { d -> out.put(JSONObject().put("name", d.name ?: d.address).put("address", d.address)) }
        return out
    }

    // type "bt" = Bluetooth (address = the printer's Bluetooth address),
    // "lan" = network (address = the printer's IP address, e.g. 192.168.2.151)
    suspend fun printBitmap(c: Context, address: String, bitmap: Bitmap, type: String = "bt") {
        lock.withLock {
            val iface = if (type == "lan") InterfaceType.Lan else InterfaceType.Bluetooth
            val printer = StarPrinter(StarConnectionSettings(iface, address, false), c)
            val commands = StarXpandCommandBuilder()
                .addDocument(
                    DocumentBuilder().addPrinter(
                        PrinterBuilder()
                            .actionPrintImage(ImageParameter(bitmap, PAPER_DOTS))
                            .actionCut(CutType.Partial)
                    )
                )
                .getCommands()
            try {
                printer.openAsync().await()
                printer.printAsync(commands).await()
            } finally {
                try { printer.closeAsync().await() } catch (_: Exception) {}
            }
        }
    }

    // "Bluetooth test" in kitchen Settings: made on the tablet, no internet needed
    fun testBitmap(): Bitmap {
        val w = PAPER_DOTS
        val h = 300
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val cv = Canvas(bmp)
        cv.drawColor(Color.WHITE)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; typeface = Typeface.DEFAULT_BOLD; textAlign = Paint.Align.CENTER }
        cv.drawRect(0f, 0f, w.toFloat(), 90f, p)
        p.color = Color.WHITE; p.textSize = 56f
        cv.drawText("BLUETOOTH TEST", w / 2f, 66f, p)
        p.color = Color.BLACK; p.textSize = 34f
        cv.drawText("Red Stone Kitchen app", w / 2f, 150f, p)
        p.textSize = 28f; p.typeface = Typeface.DEFAULT
        cv.drawText("The tablet can print to this printer.", w / 2f, 200f, p)
        return bmp
    }
}
