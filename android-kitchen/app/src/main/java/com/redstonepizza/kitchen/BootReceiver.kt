package com.redstonepizza.kitchen

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// When the tablet turns on: start printing again (if it was on).
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED && Prefs.printing(context)) {
            PrintService.start(context)
        }
    }
}
