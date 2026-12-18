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
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat

class AppBlockerService : Service() {
    companion object {
        const val ACTION_START_BLOCK = "app.wakerace.START_BLOCK"
        const val ACTION_STOP_BLOCK = "app.wakerace.STOP_BLOCK"

        private const val PREFS_NAME = "wakerace_blocker_state"
        private const val KEY_PACKAGES = "blocked_packages"
        private const val KEY_UNTIL_MS = "until_epoch_ms"
        private const val KEY_REDEMPTION_LABEL = "redemption_label"

        private val SAFE_EMERGENCY_PACKAGES = setOf(
            "com.android.systemui",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.samsung.android.dialer",
            "com.android.incallui",
            "com.android.phone",
            "com.samsung.android.incallui"
        )

        /**
         * Anti-Cheat Tamper Shield: blocks Android Settings & Package Installer while a
         * punishment is active so losers cannot force-stop or uninstall WakeRace to cheat.
         */
        private val ANTI_TAMPER_PACKAGES = setOf(
            "com.android.settings",
            "com.samsung.android.settings",
            "com.miui.securitycenter",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller",
            "com.samsung.android.packageinstaller"
        )
    }

    private val handler = Handler(Looper.getMainLooper())
    private val blockedPackages = HashSet<String>()
    private var untilEpochMs = 0L
    private var redemptionLabel = "Complete Redemption"
    private var overlayView: LinearLayout? = null
    private var overlayBadgeView: TextView? = null
    private var overlayTitleView: TextView? = null
    private var overlayTimerView: TextView? = null
    private var overlaySubView: TextView? = null
    private var emergencyBtnView: TextView? = null
    private var currentLockedKey: String? = null
    private var running = false

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    private fun roundedBg(fillHex: String, radiusDp: Int, strokeHex: String? = null, strokeDp: Int = 1): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(fillHex))
            if (strokeHex != null) {
                setStroke(dp(strokeDp), Color.parseColor(strokeHex))
            }
        }
    }

    private fun resolveFriendlyAppName(pkg: String): String {
        return try {
            val info = packageManager.getApplicationInfo(pkg, 0)
            packageManager.getApplicationLabel(info)?.toString()?.takeIf { it.isNotBlank() } ?: pkg
        } catch (_: Exception) {
            pkg
        }
    }

    private fun formatRemainingLabel(): String {
        if (untilEpochMs <= 0L) {
            return "Locked until redemption mission is completed"
        }
        val remSec = ((untilEpochMs - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
        val hours = remSec / 3600L
        val mins = (remSec % 3600L) / 60L
        val secs = remSec % 60L
        return if (hours > 0L) {
            String.format("Unlocks in %dh %02dm %02ds", hours, mins, secs)
        } else {
            String.format("Unlocks in %dm %02ds", mins, secs)
        }
    }

    private fun persistState() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putStringSet(KEY_PACKAGES, HashSet(blockedPackages))
            .putLong(KEY_UNTIL_MS, untilEpochMs)
            .putString(KEY_REDEMPTION_LABEL, redemptionLabel)
            .apply()
    }

    private fun clearPersistedState() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
    }

    private fun restoreStateIfEmpty() {
        if (blockedPackages.isNotEmpty()) return
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getStringSet(KEY_PACKAGES, null) ?: return
        if (saved.isEmpty()) return
        blockedPackages.addAll(saved)
        untilEpochMs = prefs.getLong(KEY_UNTIL_MS, 0L)
        redemptionLabel = prefs.getString(KEY_REDEMPTION_LABEL, "Complete Redemption") ?: "Complete Redemption"
    }

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (!running) return
            if (untilEpochMs > 0L && System.currentTimeMillis() >= untilEpochMs) {
                blockedPackages.clear()
                clearPersistedState()
                hideOverlay()
                stopSelf()
                return
            }
            val fg = queryForegroundPackage()
            val fullLockdown = blockedPackages.contains("*")
            val isTamperAttempt = fg != null && ANTI_TAMPER_PACKAGES.contains(fg)
            val shouldLock = fg != null &&
                fg != packageName &&
                !SAFE_EMERGENCY_PACKAGES.contains(fg) &&
                (fullLockdown || blockedPackages.contains(fg) || isTamperAttempt)

            if (shouldLock && fg != null) {
                val badge = when {
                    isTamperAttempt -> "ANTI-CHEAT TAMPER SHIELD"
                    fullLockdown -> "FULL PHONE LOCKDOWN"
                    else -> "WAKERACE PUNISHMENT"
                }
                val title = when {
                    isTamperAttempt -> "Settings & Uninstall Blocked"
                    fullLockdown -> "Phone Locked"
                    else -> "${resolveFriendlyAppName(fg)} Locked"
                }
                val sub = when {
                    isTamperAttempt -> "Nice try! Finish your redemption task or wait out your penalty timer first."
                    fullLockdown -> "Emergency calls remain available. Finish your redemption workout to unlock early."
                    else -> "You lost the WakeRace challenge. Wait out the countdown or redeem now!"
                }
                showOrUpdateOverlay(fg, badge, title, sub, showEmergency = fullLockdown)
            } else {
                hideOverlay()
            }
            handler.postDelayed(this, 450L)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP_BLOCK -> {
                blockedPackages.clear()
                clearPersistedState()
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
                persistState()
                startForegroundServiceNotification()
                if (!running) {
                    running = true
                    handler.post(pollRunnable)
                }
            }
            else -> {
                // Service restarted by Android under START_STICKY — restore active punishment!
                restoreStateIfEmpty()
                if (blockedPackages.isNotEmpty()) {
                    startForegroundServiceNotification()
                    if (!running) {
                        running = true
                        handler.post(pollRunnable)
                    }
                } else {
                    stopSelf()
                    return START_NOT_STICKY
                }
            }
        }
        return START_STICKY
    }

    private fun startForegroundServiceNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(
                NotificationChannel("wakerace_blocker", "WakeRace Blocker", NotificationManager.IMPORTANCE_LOW)
            )
        }
        startForeground(
            7002,
            NotificationCompat.Builder(this, "wakerace_blocker")
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle("WakeRace Punishment Active")
                .setContentText("Anti-cheat shield active until timer expires or redemption completes.")
                .setOngoing(true)
                .build()
        )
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

    private fun showOrUpdateOverlay(
        key: String,
        badgeText: String,
        titleText: String,
        subText: String,
        showEmergency: Boolean
    ) {
        if (!Settings.canDrawOverlays(this)) return

        if (overlayView != null) {
            overlayTimerView?.text = formatRemainingLabel()
            if (currentLockedKey != key) {
                currentLockedKey = key
                overlayBadgeView?.text = badgeText
                overlayTitleView?.text = titleText
                overlaySubView?.text = subText
                emergencyBtnView?.visibility = if (showEmergency) android.view.View.VISIBLE else android.view.View.GONE
            }
            return
        }

        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val type = if (Build.VERSION.SDK_INT >= 26) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val badge = TextView(this).apply {
            text = badgeText
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.12f
            setTextColor(Color.parseColor("#D92D4B"))
            background = roundedBg("#FDECEF", 99, "#F5B8C4", 1)
            setPadding(dp(14), dp(6), dp(14), dp(6))
            gravity = Gravity.CENTER
        }

        val title = TextView(this).apply {
            text = titleText
            textSize = 24f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#17191E"))
            gravity = Gravity.CENTER
            setPadding(0, dp(18), 0, dp(8))
        }

        val timer = TextView(this).apply {
            text = formatRemainingLabel()
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#D96B27"))
            background = roundedBg("#FEF2E8", 12, "#F5CFAF", 1)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            gravity = Gravity.CENTER
        }

        val sub = TextView(this).apply {
            text = subText
            textSize = 13f
            setTextColor(Color.parseColor("#636A78"))
            gravity = Gravity.CENTER
            setPadding(dp(6), dp(14), dp(6), dp(22))
        }

        val redeemBtn = TextView(this).apply {
            text = redemptionLabel
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#FFFFFF"))
            background = roundedBg("#F05A37", 16)
            setPadding(dp(20), dp(15), dp(20), dp(15))
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            setOnClickListener {
                hideOverlay()
                packageManager.getLaunchIntentForPackage(packageName)?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                }?.let { startActivity(it) }
            }
        }

        val emergencyBtn = TextView(this).apply {
            text = "Emergency Call"
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#17191E"))
            background = roundedBg("#EFEAE0", 14, "#DFD7C8", 1)
            setPadding(dp(18), dp(11), dp(18), dp(11))
            gravity = Gravity.CENTER
            visibility = if (showEmergency) android.view.View.VISIBLE else android.view.View.GONE
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(10) }
            setOnClickListener {
                hideOverlay()
                val dial = Intent(Intent.ACTION_DIAL, Uri.parse("tel:")).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                try {
                    startActivity(dial)
                } catch (_: Exception) {}
            }
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = roundedBg("#FFFFFF", 24, "#DFD7C8", 1)
            setPadding(dp(24), dp(28), dp(24), dp(24))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            addView(badge)
            addView(title)
            addView(timer)
            addView(sub)
            addView(redeemBtn)
            addView(emergencyBtn)
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#FAF7F2"))
            setPadding(dp(22), dp(28), dp(22), dp(28))
            addView(card)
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
        overlayBadgeView = badge
        overlayTitleView = title
        overlayTimerView = timer
        overlaySubView = sub
        emergencyBtnView = emergencyBtn
        currentLockedKey = key
    }

    private fun hideOverlay() {
        overlayView?.let {
            try {
                (getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(it)
            } catch (_: Exception) {}
        }
        overlayView = null
        overlayBadgeView = null
        overlayTitleView = null
        overlayTimerView = null
        overlaySubView = null
        emergencyBtnView = null
        currentLockedKey = null
    }

    override fun onDestroy() {
        running = false
        handler.removeCallbacks(pollRunnable)
        hideOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
