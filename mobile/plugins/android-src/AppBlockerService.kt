package app.wakerace.mobile.wakerace

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat

class AppBlockerService : Service() {
    companion object {
        const val ACTION_START_BLOCK = "app.wakerace.START_BLOCK"
        const val ACTION_STOP_BLOCK = "app.wakerace.STOP_BLOCK"
        private val SAFE_EMERGENCY_PACKAGES = setOf(
            "com.android.systemui",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.samsung.android.dialer",
            "com.android.incallui",
            "com.android.phone",
            "com.samsung.android.incallui"
        )
    }

    private val handler = Handler(Looper.getMainLooper())
    private val blockedPackages = HashSet<String>()
    private var untilEpochMs = 0L
    private var redemptionLabel = "Complete Redemption"
    private var overlayView: LinearLayout? = null
    private var running = false

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (!running) return
            if (untilEpochMs > 0L && System.currentTimeMillis() >= untilEpochMs) {
                blockedPackages.clear()
                hideOverlay()
                stopSelf()
                return
            }
            val fg = queryForegroundPackage()
            val fullLockdown = blockedPackages.contains("*")
            val shouldLock = fg != null &&
                fg != packageName &&
                !SAFE_EMERGENCY_PACKAGES.contains(fg) &&
                (fullLockdown || blockedPackages.contains(fg))
            if (shouldLock && fg != null) {
                showOverlay(if (fullLockdown) "FULL PHONE LOCKED" else fg)
            } else {
                hideOverlay()
            }
            handler.postDelayed(this, 500L)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP_BLOCK -> {
                blockedPackages.clear()
                running = false
                hideOverlay()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START_BLOCK -> {
                blockedPackages.clear()
                blockedPackages.addAll(intent.getStringArrayListExtra("packages") ?: arrayListOf())
                untilEpochMs = intent.getLongExtra("untilEpochMs", 0L)
                redemptionLabel = intent.getStringExtra("redemptionLabel") ?: "Complete Redemption"
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (Build.VERSION.SDK_INT >= 26) {
                    nm.createNotificationChannel(NotificationChannel("wakerace_blocker", "WakeRace Blocker", NotificationManager.IMPORTANCE_LOW))
                }
                startForeground(
                    7002,
                    NotificationCompat.Builder(this, "wakerace_blocker")
                        .setSmallIcon(android.R.drawable.ic_lock_lock)
                        .setContentTitle("WakeRace Punishment Active")
                        .setContentText("Blocked apps remain locked until timer or redemption.")
                        .setOngoing(true)
                        .build()
                )
                if (!running) {
                    running = true
                    handler.post(pollRunnable)
                }
            }
        }
        return START_STICKY
    }

    private fun queryForegroundPackage(): String? {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val end = System.currentTimeMillis()
        val events = usm.queryEvents(end - 5000L, end)
        var latest: String? = null
        val ev = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(ev)
            if (ev.eventType == UsageEvents.Event.ACTIVITY_RESUMED) latest = ev.packageName
        }
        return latest
    }

    private fun showOverlay(pkg: String) {
        if (overlayView != null || !Settings.canDrawOverlays(this)) return
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val type = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#F209090B"))
            setPadding(64, 64, 64, 64)
            addView(TextView(context).apply {
                text = "WAKERACE PUNISHMENT"
                textSize = 13f
                setTextColor(Color.parseColor("#F43F5E"))
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = if (pkg == "FULL PHONE LOCKED") "FULL PHONE LOCKED" else "Blocked: $pkg"
                textSize = 22f
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
                setPadding(0, 20, 0, 14)
            })
            addView(Button(context).apply {
                text = redemptionLabel
                setBackgroundColor(Color.parseColor("#10B981"))
                setTextColor(Color.BLACK)
                setOnClickListener {
                    hideOverlay()
                    packageManager.getLaunchIntentForPackage(packageName)?.apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }?.let { startActivity(it) }
                }
            })
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            type,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        )
        wm.addView(root, params)
        overlayView = root
    }

    private fun hideOverlay() {
        overlayView?.let {
            try {
                (getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(it)
            } catch (_: Exception) {}
        }
        overlayView = null
    }

    override fun onDestroy() {
        running = false
        handler.removeCallbacks(pollRunnable)
        hideOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
