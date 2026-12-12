package app.wakerace.mobile.wakerace

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val svc = Intent(context, AlarmSoundService::class.java).apply {
            putExtra("title", intent.getStringExtra("title") ?: "WakeRace Alarm")
            intent.getStringExtra("ringtoneUri")?.let { putExtra("ringtoneUri", it) }
        }
        ContextCompat.startForegroundService(context, svc)
    }
}
