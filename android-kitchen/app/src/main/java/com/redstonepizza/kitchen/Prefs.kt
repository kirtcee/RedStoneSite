package com.redstonepizza.kitchen

import android.content.Context
import android.content.SharedPreferences

// What the app remembers on this tablet.
object Prefs {
    private fun sp(c: Context): SharedPreferences = c.getSharedPreferences("kitchen", Context.MODE_PRIVATE)

    // the kitchen screen's address, e.g. https://redstonepizza.net/kitchen
    fun siteUrl(c: Context): String = sp(c).getString("siteUrl", "") ?: ""
    fun setSiteUrl(c: Context, v: String) = sp(c).edit().putString("siteUrl", v).apply()

    // the print queue address (kitchen Settings hands it over), and whether
    // this tablet prints the tickets over Bluetooth
    fun printUrl(c: Context): String = sp(c).getString("printUrl", "") ?: ""
    fun setPrintUrl(c: Context, v: String) = sp(c).edit().putString("printUrl", v).apply()
    fun printing(c: Context): Boolean = sp(c).getBoolean("printing", false)
    fun setPrinting(c: Context, v: Boolean) = sp(c).edit().putBoolean("printing", v).apply()

    // the paired Bluetooth printer
    fun printerAddress(c: Context): String = sp(c).getString("printerAddress", "") ?: ""
    fun printerName(c: Context): String = sp(c).getString("printerName", "") ?: ""
    fun setPrinter(c: Context, address: String, name: String) =
        sp(c).edit().putString("printerAddress", address).putString("printerName", name).apply()

    // how the tablet reaches the printer: "bt" (Bluetooth) or "lan" (network, by IP address)
    fun connType(c: Context): String = sp(c).getString("connType", "bt") ?: "bt"
    fun lanIp(c: Context): String = sp(c).getString("lanIp", "") ?: ""
    fun setConnection(c: Context, type: String, ip: String) =
        sp(c).edit().putString("connType", if (type == "lan") "lan" else "bt").putString("lanIp", ip.trim()).apply()
    // what to connect to, for Star's library
    fun target(c: Context): Pair<String, String> =
        if (connType(c) == "lan") "lan" to lanIp(c) else "bt" to printerAddress(c)

    // last things that happened (shown in kitchen Settings)
    fun lastPollMs(c: Context): Long = sp(c).getLong("lastPollMs", 0)
    fun lastPrintMs(c: Context): Long = sp(c).getLong("lastPrintMs", 0)
    fun lastError(c: Context): String = sp(c).getString("lastError", "") ?: ""
    fun lastErrorMs(c: Context): Long = sp(c).getLong("lastErrorMs", 0)
    fun notePoll(c: Context) = sp(c).edit().putLong("lastPollMs", System.currentTimeMillis()).apply()
    fun notePrinted(c: Context) = sp(c).edit().putLong("lastPrintMs", System.currentTimeMillis()).putString("lastError", "").apply()
    fun noteError(c: Context, msg: String) =
        sp(c).edit().putString("lastError", msg.take(300)).putLong("lastErrorMs", System.currentTimeMillis()).apply()
}
