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
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat

class AlarmSoundService : Service() {
    companion object {
        const val ACTION_STOP = "app.wakerace.mobile.wakerace.ACTION_STOP_ALARM"
        const val NOTIF_ID = 7001
        const val CHANNEL_ID = "wakerace_alarm_channel"
        private const val AUTO_SILENCE_MS = 10 * 60 * 1000L

        @Volatile
        var isRinging: Boolean = false
        @Volatile
        var currentAlarmId: String? = null
        @Volatile
        var currentTitle: String? = null
        @Volatile
        var currentRingtoneUri: String? = null
        @Volatile
        var startedAtMs: Long = 0L

        fun clearPrefsAndState(context: Context) {
            isRinging = false
            currentAlarmId = null
            currentTitle = null
            currentRingtoneUri = null
            startedAtMs = 0L
            context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
                .edit()
                .remove("pending_alarm_id")
                .apply()
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_ID)
        }
    }

    private var mediaPlayer: MediaPlayer? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val autoSilenceRunnable = Runnable {
        stopSelfAndClear()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null || intent.action == ACTION_STOP) {
            stopSelfAndClear()
            return START_NOT_STICKY
        }

        val alarmId = intent.getStringExtra("alarmId")
        val title = intent.getStringExtra("title") ?: "WakeRace Alarm"
        val ringtoneUriExtra = intent.getStringExtra("ringtoneUri")

        if (isRinging && !alarmId.isNullOrBlank() && currentAlarmId == alarmId && mediaPlayer?.isPlaying == true) {
            return START_NOT_STICKY
        }

        if (!alarmId.isNullOrBlank()) {
            getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("pending_alarm_id", alarmId)
                .apply()
        }

        isRinging = true
        currentAlarmId = alarmId
        currentTitle = title
        currentRingtoneUri = ringtoneUriExtra ?: "default"
        startedAtMs = System.currentTimeMillis()

        mainHandler.removeCallbacks(autoSilenceRunnable)
        mainHandler.postDelayed(autoSilenceRunnable, AUTO_SILENCE_MS)

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel(CHANNEL_ID, "WakeRace Alarms", NotificationManager.IMPORTANCE_HIGH)
            nm.createNotificationChannel(ch)
        }

        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            if (!alarmId.isNullOrBlank()) {
                putExtra("alarmId", alarmId)
            }
        }
        val pi = PendingIntent.getActivity(
            this,
            1001,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, AlarmSoundService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            this,
            1002,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText("Tap to open WakeRace & dismiss alarm")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .setDeleteIntent(stopPi)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Silence Alarm", stopPi)
            .setOngoing(true)
            .build()
        startForeground(NOTIF_ID, notif)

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
        return START_NOT_STICKY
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

    private fun stopSelfAndClear() {
        mainHandler.removeCallbacks(autoSilenceRunnable)
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        } catch (_: Exception) {}
        mediaPlayer = null
        clearPrefsAndState(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(autoSilenceRunnable)
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        } catch (_: Exception) {}
        mediaPlayer = null
        clearPrefsAndState(this)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
