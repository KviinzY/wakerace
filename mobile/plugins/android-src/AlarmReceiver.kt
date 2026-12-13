package app.wakerace.mobile.wakerace

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId")
        val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val activeIds = prefs.getStringSet("active_alarm_ids", emptySet()) ?: emptySet()

        if (alarmId.isNullOrBlank() || !activeIds.contains(alarmId)) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val cancelIntent = Intent(context, AlarmReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
                context,
                alarmId?.hashCode() ?: 0,
                cancelIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
            pi.cancel()
            return
        }

        if (alarmId.startsWith("drop-")) {
            val nextSet = HashSet(activeIds)
            nextSet.remove(alarmId)
            prefs.edit().putStringSet("active_alarm_ids", nextSet).apply()
        }

        val svc = Intent(context, AlarmSoundService::class.java).apply {
            putExtra("alarmId", alarmId)
            putExtra("title", intent.getStringExtra("title") ?: "WakeRace Alarm")
            intent.getStringExtra("ringtoneUri")?.let { putExtra("ringtoneUri", it) }
        }
        ContextCompat.startForegroundService(context, svc)
    }
}
