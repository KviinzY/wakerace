package app.wakerace.mobile.wakerace

import android.app.Activity
import android.app.AlarmManager
import android.app.AppOpsManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar

class WakeRaceBlockerModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        private const val RINGTONE_PICKER_REQ = 7331
    }

    private var ringtonePromise: Promise? = null

    private val activityListener = object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
            if (requestCode != RINGTONE_PICKER_REQ) return
            val promise = ringtonePromise ?: return
            ringtonePromise = null

            if (resultCode != Activity.RESULT_OK) {
                promise.resolve(null)
                return
            }

            val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                data?.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                data?.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
            }

            if (uri == null) {
                promise.resolve(null)
                return
            }

            val title = try {
                RingtoneManager.getRingtone(reactCtx, uri)?.getTitle(reactCtx)
                    ?: "Phone Alarm Sound"
            } catch (_: Exception) {
                "Phone Alarm Sound"
            }
            val map = Arguments.createMap()
            map.putString("uri", uri.toString())
            map.putString("title", title)
            promise.resolve(map)
        }
    }

    init {
        reactCtx.addActivityEventListener(activityListener)
    }

    override fun getName(): String = "WakeRaceBlocker"

    @ReactMethod
    fun getDefaultAlarmRingtone(promise: Promise) {
        val defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val title = try {
            if (defaultUri != null) {
                RingtoneManager.getRingtone(reactCtx, defaultUri)?.getTitle(reactCtx)
            } else null
        } catch (_: Exception) {
            null
        } ?: "Phone Default Alarm"
        val map = Arguments.createMap()
        map.putString("uri", defaultUri?.toString() ?: "default")
        map.putString("title", title)
        promise.resolve(map)
    }

    @ReactMethod
    fun pickSystemRingtone(currentUri: String?, promise: Promise) {
        val activity = reactCtx.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Android activity available")
            return
        }
        ringtonePromise?.resolve(null)
        ringtonePromise = promise

        val defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        val existingUri = currentUri?.takeIf { it.isNotBlank() && it != "default" }?.let {
            try {
                Uri.parse(it)
            } catch (_: Exception) {
                defaultUri
            }
        } ?: defaultUri

        val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
            putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
            putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Choose Phone Alarm Sound")
            if (defaultUri != null) {
                putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, defaultUri)
            }
            if (existingUri != null) {
                putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, existingUri)
            }
        }
        activity.startActivityForResult(intent, RINGTONE_PICKER_REQ)
    }

    private fun getActiveAlarmIds(): HashSet<String> {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val raw = prefs.getStringSet("active_alarm_ids", emptySet()) ?: emptySet()
        return HashSet(raw)
    }

    private fun addActiveAlarmId(alarmId: String) {
        val set = getActiveAlarmIds()
        set.add(alarmId)
        reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
            .edit()
            .putStringSet("active_alarm_ids", set)
            .apply()
    }

    private fun removeActiveAlarmId(alarmId: String) {
        val set = getActiveAlarmIds()
        if (set.remove(alarmId)) {
            reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
                .edit()
                .putStringSet("active_alarm_ids", set)
                .apply()
        }
    }

    private fun cancelPendingAlarmById(alarmId: String) {
        val am = reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(reactCtx, AlarmReceiver::class.java)
        val pi = PendingIntent.getBroadcast(
            reactCtx,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        am.cancel(pi)
        pi.cancel()
    }

    @ReactMethod
    fun scheduleAlarm(
        alarmId: String,
        title: String,
        hour: Int,
        minute: Int,
        ringtoneUri: String?,
        repeatDays: ReadableArray?,
        promise: Promise
    ) {
        addActiveAlarmId(alarmId)
        val am = reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(reactCtx, AlarmReceiver::class.java).apply {
            putExtra("alarmId", alarmId)
            putExtra("title", title)
            if (!ringtoneUri.isNullOrBlank()) {
                putExtra("ringtoneUri", ringtoneUri)
            }
        }
        val pi = PendingIntent.getBroadcast(
            reactCtx,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val allowedDays = HashSet<Int>()
        if (repeatDays != null) {
            for (i in 0 until repeatDays.size()) {
                val jsDay = repeatDays.getInt(i)
                if (jsDay in 0..6) {
                    allowedDays.add(jsDay + 1) // Calendar.SUNDAY = 1 .. Calendar.SATURDAY = 7
                }
            }
        }

        val nowMs = System.currentTimeMillis()
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (allowedDays.isEmpty()) {
            if (cal.timeInMillis <= nowMs) cal.add(Calendar.DAY_OF_YEAR, 1)
        } else {
            var guard = 0
            while ((cal.timeInMillis <= nowMs || !allowedDays.contains(cal.get(Calendar.DAY_OF_WEEK))) && guard < 8) {
                cal.add(Calendar.DAY_OF_YEAR, 1)
                guard++
            }
        }

        am.setAlarmClock(AlarmManager.AlarmClockInfo(cal.timeInMillis, pi), pi)
        promise.resolve(true)
    }

    @ReactMethod
    fun scheduleOneShotAlarm(
        alarmId: String,
        title: String,
        triggerAtMs: Double,
        ringtoneUri: String?,
        promise: Promise
    ) {
        val targetMs = triggerAtMs.toLong()
        if (targetMs <= System.currentTimeMillis()) {
            removeActiveAlarmId(alarmId)
            cancelPendingAlarmById(alarmId)
            promise.resolve(false)
            return
        }
        addActiveAlarmId(alarmId)
        val am = reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(reactCtx, AlarmReceiver::class.java).apply {
            putExtra("alarmId", alarmId)
            putExtra("title", title)
            if (!ringtoneUri.isNullOrBlank()) {
                putExtra("ringtoneUri", ringtoneUri)
            }
        }
        val pi = PendingIntent.getBroadcast(
            reactCtx,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        am.setAlarmClock(AlarmManager.AlarmClockInfo(targetMs, pi), pi)
        promise.resolve(true)
    }

    @ReactMethod
    fun syncBackgroundSession(serverUrl: String, token: String, userId: String, promise: Promise) {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("bg_server_url", serverUrl)
            .putString("bg_token", token)
            .putString("bg_user_id", userId)
            .apply()
        DareCheckReceiver.ensureChannel(reactCtx)
        DareCheckReceiver.scheduleNext(reactCtx, 15_000L)
        promise.resolve(true)
    }

    @ReactMethod
    fun clearBackgroundSession(promise: Promise) {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        prefs.edit()
            .remove("bg_server_url")
            .remove("bg_token")
            .remove("bg_user_id")
            .apply()
        DareCheckReceiver.cancel(reactCtx)
        promise.resolve(true)
    }

    @ReactMethod
    fun showDareNotification(idKey: String, title: String, body: String, openTab: String, promise: Promise) {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val seen = HashSet(prefs.getStringSet("seen_dare_keys", emptySet()) ?: emptySet())
        if (seen.contains(idKey)) {
            promise.resolve(false)
            return
        }
        seen.add(idKey)
        prefs.edit().putStringSet("seen_dare_keys", seen).apply()
        DareCheckReceiver.postNotification(reactCtx, idKey.hashCode(), title, body, openTab)
        promise.resolve(true)
    }

    @ReactMethod
    fun consumePendingOpenTab(promise: Promise) {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val pendingTab = prefs.getString("pending_open_tab", null)
        if (!pendingTab.isNullOrBlank()) {
            prefs.edit().remove("pending_open_tab").apply()
            promise.resolve(pendingTab)
        } else {
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun consumePendingAlarmId(promise: Promise) {
        val prefs = reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val pendingId = prefs.getString("pending_alarm_id", null)
        if (!pendingId.isNullOrBlank()) {
            prefs.edit().remove("pending_alarm_id").apply()
            promise.resolve(pendingId)
        } else {
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun getActiveRingingAlarm(promise: Promise) {
        if (!AlarmSoundService.isRinging) {
            promise.resolve(null)
            return
        }
        val map = Arguments.createMap()
        map.putBoolean("isRinging", true)
        map.putString("alarmId", AlarmSoundService.currentAlarmId ?: "")
        map.putString("title", AlarmSoundService.currentTitle ?: "WakeRace Alarm")
        map.putString("ringtoneUri", AlarmSoundService.currentRingtoneUri ?: "default")
        map.putDouble("startedAtMs", AlarmSoundService.startedAtMs.toDouble())
        promise.resolve(map)
    }

    @ReactMethod
    fun pruneScheduledAlarms(validIds: ReadableArray, promise: Promise) {
        val validSet = HashSet<String>()
        for (i in 0 until validIds.size()) {
            validIds.getString(i)?.let { validSet.add(it) }
        }
        val active = getActiveAlarmIds()
        val toKeep = HashSet<String>()
        for (id in active) {
            if (validSet.contains(id)) {
                toKeep.add(id)
            } else {
                cancelPendingAlarmById(id)
            }
        }
        reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
            .edit()
            .putStringSet("active_alarm_ids", toKeep)
            .apply()
        promise.resolve(true)
    }

    @ReactMethod
    fun cancelAlarm(alarmId: String, promise: Promise) {
        removeActiveAlarmId(alarmId)
        cancelPendingAlarmById(alarmId)
        if (AlarmSoundService.isRinging && AlarmSoundService.currentAlarmId == alarmId) {
            AlarmSoundService.clearPrefsAndState(reactCtx)
            reactCtx.stopService(Intent(reactCtx, AlarmSoundService::class.java))
        }
        promise.resolve(true)
    }

    @ReactMethod
    fun cancelAllAlarms(promise: Promise) {
        val active = getActiveAlarmIds()
        for (id in active) {
            cancelPendingAlarmById(id)
        }
        reactCtx.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
            .edit()
            .putStringSet("active_alarm_ids", emptySet())
            .remove("pending_alarm_id")
            .apply()
        AlarmSoundService.clearPrefsAndState(reactCtx)
        reactCtx.stopService(Intent(reactCtx, AlarmSoundService::class.java))
        promise.resolve(true)
    }

    @ReactMethod
    fun startAlarmRinging(alarmId: String?, title: String, ringtoneUri: String?, promise: Promise) {
        val svc = Intent(reactCtx, AlarmSoundService::class.java).apply {
            if (!alarmId.isNullOrBlank()) {
                putExtra("alarmId", alarmId)
            }
            putExtra("title", title)
            if (!ringtoneUri.isNullOrBlank()) {
                putExtra("ringtoneUri", ringtoneUri)
            }
        }
        ContextCompat.startForegroundService(reactCtx, svc)
        promise.resolve(true)
    }

    @ReactMethod
    fun stopAlarmRinging(promise: Promise) {
        AlarmSoundService.clearPrefsAndState(reactCtx)
        reactCtx.stopService(Intent(reactCtx, AlarmSoundService::class.java))
        promise.resolve(true)
    }

    @ReactMethod
    fun startAppBlock(
        punishmentId: String,
        packages: ReadableArray,
        untilEpochMs: Double,
        redemptionLabel: String,
        promise: Promise
    ) {
        val list = ArrayList<String>()
        for (i in 0 until packages.size()) {
            packages.getString(i)?.let { list.add(it) }
        }
        val intent = Intent(reactCtx, AppBlockerService::class.java).apply {
            action = AppBlockerService.ACTION_START_BLOCK
            putExtra("punishmentId", punishmentId)
            putStringArrayListExtra("packages", list)
            putExtra("untilEpochMs", untilEpochMs.toLong())
            putExtra("redemptionLabel", redemptionLabel)
        }
        ContextCompat.startForegroundService(reactCtx, intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun stopAppBlock(punishmentId: String, promise: Promise) {
        val intent = Intent(reactCtx, AppBlockerService::class.java).apply {
            action = AppBlockerService.ACTION_STOP_BLOCK
            putExtra("punishmentId", punishmentId)
        }
        reactCtx.startService(intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun getInstalledApps(promise: Promise) {
        val pm = reactCtx.packageManager
        val apps = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            .filter { (it.flags and ApplicationInfo.FLAG_SYSTEM) == 0 }
            .sortedBy { pm.getApplicationLabel(it).toString() }
            .take(80)
        val arr = Arguments.createArray()
        for (app in apps) {
            val map = Arguments.createMap()
            map.putString("displayName", pm.getApplicationLabel(app).toString())
            map.putString("packageId", app.packageName)
            arr.pushMap(map)
        }
        promise.resolve(arr)
    }

    @ReactMethod
    fun getPermissionsStatus(promise: Promise) {
        val appOps = reactCtx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= 29) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                android.os.Process.myUid(),
                reactCtx.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                android.os.Process.myUid(),
                reactCtx.packageName
            )
        }
        val map = Arguments.createMap()
        map.putBoolean("usageStats", mode == AppOpsManager.MODE_ALLOWED)
        map.putBoolean("overlay", Settings.canDrawOverlays(reactCtx))
        map.putBoolean(
            "exactAlarm",
            if (Build.VERSION.SDK_INT >= 31)
                (reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).canScheduleExactAlarms()
            else true
        )
        promise.resolve(map)
    }

    @ReactMethod
    fun requestPermission(kind: String, promise: Promise) {
        val intent = when (kind) {
            "usage_stats" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            "overlay" -> Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactCtx.packageName}")
            )
            "exact_alarm" -> if (Build.VERSION.SDK_INT >= 31) {
                Intent(
                    Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:${reactCtx.packageName}")
                )
            } else null
            else -> null
        }
        intent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (intent != null) reactCtx.startActivity(intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun downloadAndInstallUpdate(apkUrl: String, promise: Promise) {
        Thread {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    !reactCtx.packageManager.canRequestPackageInstalls()
                ) {
                    val permIntent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${reactCtx.packageName}")
                    ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                    reactCtx.startActivity(permIntent)
                    promise.resolve(false)
                    return@Thread
                }

                var currentUrl = apkUrl
                var conn: HttpURLConnection
                var redirects = 0
                while (true) {
                    conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 20000
                        readTimeout = 60000
                        setRequestProperty("User-Agent", "WakeRace-Updater")
                    }
                    val code = conn.responseCode
                    if (code in 300..399 && redirects < 6) {
                        val nextLoc = conn.getHeaderField("Location") ?: break
                        conn.disconnect()
                        currentUrl = nextLoc
                        redirects++
                    } else {
                        break
                    }
                }

                val dir = reactCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: reactCtx.cacheDir
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, "WakeRace-update.apk")
                conn.inputStream.use { input ->
                    FileOutputStream(outFile).use { output ->
                        input.copyTo(output)
                    }
                }
                conn.disconnect()

                val apkUri = FileProvider.getUriForFile(
                    reactCtx,
                    "${reactCtx.packageName}.fileprovider",
                    outFile
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(apkUri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactCtx.startActivity(installIntent)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("UPDATE_FAILED", e.message ?: "Failed to download APK", e)
            }
        }.start()
    }
}
