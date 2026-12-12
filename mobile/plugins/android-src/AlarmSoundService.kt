package app.wakerace.mobile.wakerace

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

class AlarmSoundService : Service() {
    private var mediaPlayer: MediaPlayer? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val alarmId = intent?.getStringExtra("alarmId")
        val title = intent?.getStringExtra("title") ?: "WakeRace Alarm"
        val ringtoneUriExtra = intent?.getStringExtra("ringtoneUri")
        if (!alarmId.isNullOrBlank()) {
            getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("pending_alarm_id", alarmId)
                .apply()
        }
        val channelId = "wakerace_alarm_channel"
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel(channelId, "WakeRace Alarms", NotificationManager.IMPORTANCE_HIGH)
            nm.createNotificationChannel(ch)
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            if (!alarmId.isNullOrBlank()) {
                putExtra("alarmId", alarmId)
            }
        }
        val pi = PendingIntent.getActivity(this, 1001, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notif = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText("Tap to dismiss alarm & start your WakeRace!")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setFullScreenIntent(pi, true)
            .setOngoing(true)
            .build()
        startForeground(7001, notif)
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        } catch (_: Exception) {}
        mediaPlayer = null

        val defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val parsedUri = ringtoneUriExtra?.takeIf { it.isNotBlank() && it != "default" }?.let {
            try {
                android.net.Uri.parse(it)
            } catch (_: Exception) {
                null
            }
        }
        val targetUri = parsedUri ?: defaultUri
        try {
            startAlarmPlayback(targetUri)
        } catch (_: Exception) {
            if (defaultUri != null && targetUri != defaultUri) {
                try {
                    startAlarmPlayback(defaultUri)
                } catch (_: Exception) {}
            }
        }
        return START_STICKY
    }

    private fun startAlarmPlayback(uri: android.net.Uri?) {
        if (uri == null) return
        mediaPlayer = MediaPlayer().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            setDataSource(applicationContext, uri)
            isLooping = true
            prepare()
            start()
        }
    }

    override fun onDestroy() {
        mediaPlayer?.stop()
        mediaPlayer?.release()
        mediaPlayer = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
