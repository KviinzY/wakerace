package app.wakerace.mobile.wakerace

import android.app.AlarmManager
import android.app.AppOpsManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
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

    override fun getName(): String = "WakeRaceBlocker"

    @ReactMethod
    fun scheduleAlarm(alarmId: String, title: String, hour: Int, minute: Int, promise: Promise) {
        val am = reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(reactCtx, AlarmReceiver::class.java).apply {
            putExtra("alarmId", alarmId)
            putExtra("title", title)
        }
        val pi = PendingIntent.getBroadcast(
            reactCtx,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        am.setAlarmClock(AlarmManager.AlarmClockInfo(cal.timeInMillis, pi), pi)
        promise.resolve(true)
    }

    @ReactMethod
    fun stopAlarmRinging(promise: Promise) {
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
