package app.wakerace.mobile.wakerace

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Lightweight native Android background watcher that polls WakeRace every ~90s while signed in.
 * Delivers real high-priority heads-up phone notifications for incoming Mandatory Dares,
 * 1v1 Live Duels, Custom Offers & Friend Requests, AND automatically starts AppBlockerService
 * when an ignored dare expires into a real punishment — even if the app was swiped closed.
 */
class DareCheckReceiver : BroadcastReceiver() {

    companion object {
        const val CHANNEL_ID = "wakerace_dares_v1"
        const val POLL_INTERVAL_MS = 90_000L
        const val REQ_CODE = 88421

        fun scheduleNext(context: Context, delayMs: Long = POLL_INTERVAL_MS) {
            val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
            val token = prefs.getString("bg_token", null)
            val serverUrl = prefs.getString("bg_server_url", null)
            if (token.isNullOrBlank() || serverUrl.isNullOrBlank()) {
                cancel(context)
                return
            }
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, DareCheckReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
                context,
                REQ_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val triggerAt = System.currentTimeMillis() + delayMs
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        }

        fun cancel(context: Context) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, DareCheckReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
                context,
                REQ_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
            pi.cancel()
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    val ch = NotificationChannel(
                        CHANNEL_ID,
                        "Friend Dares & 1v1 Duels",
                        NotificationManager.IMPORTANCE_HIGH
                    ).apply {
                        description = "Urgent alerts for incoming Mandatory Dares, 1v1 Live Duels, and friend requests."
                        enableVibration(true)
                        vibrationPattern = longArrayOf(0, 220, 120, 220)
                    }
                    nm.createNotificationChannel(ch)
                }
            }
        }

        fun postNotification(
            context: Context,
            notifId: Int,
            title: String,
            body: String,
            openTab: String = "dares"
        ) {
            ensureChannel(context)
            val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra("openTab", openTab)
            }
            val pi = if (launch != null) {
                PendingIntent.getActivity(
                    context,
                    notifId,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            } else null

            // Store tab hint so cold/warm start opens Friends -> Dares directly
            prefs.edit().putString("pending_open_tab", openTab).apply()

            val iconRes = context.applicationInfo.icon
            val notif = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(iconRes)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .apply {
                    if (pi != null) setContentIntent(pi)
                }
                .build()

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(notifId, notif)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val token = prefs.getString("bg_token", null)
        val serverUrl = prefs.getString("bg_server_url", null)?.trimEnd('/')
        val myUserId = prefs.getString("bg_user_id", null)
        if (token.isNullOrBlank() || serverUrl.isNullOrBlank() || myUserId.isNullOrBlank()) {
            return
        }

        val pendingResult = goAsync()
        Thread {
            try {
                checkFriendsHub(context, serverUrl, token, myUserId)
                checkActivePunishments(context, serverUrl, token)
            } catch (_: Exception) {
                // Ignore transient network errors; retry on next poll
            } finally {
                try {
                    scheduleNext(context, POLL_INTERVAL_MS)
                } catch (_: Exception) {}
                pendingResult.finish()
            }
        }.start()
    }

    private fun httpGetJson(urlStr: String, token: String): String? {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8000
            readTimeout = 8000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader().use { it.readText() }
            } else null
        } finally {
            conn.disconnect()
        }
    }

    private fun summarizeMission(missionObj: JSONObject?): String {
        val cfg = missionObj?.optJSONObject("config") ?: return "WakeRace Mission"
        return when (cfg.optString("type")) {
            "pose_exercise" -> {
                val ex = cfg.optString("exercise", "pushups")
                val target = cfg.optInt("target", 10)
                val isTimed = ex == "plank_seconds" || ex == "wall_sit_seconds"
                val label = when (ex) {
                    "pushups" -> "Push-ups"
                    "chair_dips" -> "Chair Dips"
                    "squats" -> "Squats"
                    "situps" -> "Sit-ups"
                    "jumping_jacks" -> "Jumping Jacks"
                    "plank_seconds" -> "Plank Hold"
                    "high_knees" -> "High Knees"
                    "lunges" -> "Lunges"
                    "burpees" -> "Burpees"
                    "wall_sit_seconds" -> "Wall Sit"
                    else -> "Exercise"
                }
                "${target}${if (isTimed) "s" else "x"} $label"
            }
            "photo_proof" -> {
                when (cfg.optString("preset")) {
                    "made_bed" -> "Photo: Made Bed"
                    "brush_teeth" -> "Photo: Brush Teeth"
                    "glass_of_water" -> "Photo: Glass of Water"
                    else -> "Photo Proof"
                }
            }
            else -> "WakeRace Challenge"
        }
    }

    private fun checkFriendsHub(
        context: Context,
        serverUrl: String,
        token: String,
        myUserId: String
    ) {
        val raw = httpGetJson("$serverUrl/api/friends/hub", token) ?: return
        val hub = JSONObject(raw)
        val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val seen = HashSet(prefs.getStringSet("seen_dare_keys", emptySet()) ?: emptySet())
        var changed = false

        val challenges = hub.optJSONArray("challenges") ?: JSONArray()
        for (i in 0 until challenges.length()) {
            val ch = challenges.optJSONObject(i) ?: continue
            val id = ch.optString("id")
            val status = ch.optString("status")
            val kind = ch.optString("kind")
            val senderId = ch.optString("sender_id")
            val recipientId = ch.optString("recipient_id")
            val turnUserId = ch.optString("turn_user_id")
            val senderName = ch.optString("sender_name", "Friend")
            val deadlineMins = ch.optInt("deadline_minutes", 30)

            val isActionable = when (status) {
                "active" -> {
                    if (kind == "live_duel") {
                        (senderId == myUserId && ch.isNull("sender_elapsed_ms")) ||
                            (recipientId == myUserId && ch.isNull("recipient_elapsed_ms"))
                    } else {
                        recipientId == myUserId
                    }
                }
                "pending_offer", "counter_offered" -> turnUserId == myUserId
                else -> false
            }
            if (!isActionable || id.isBlank()) continue

            val key = "ch:$id:$status"
            if (seen.contains(key)) continue
            seen.add(key)
            changed = true

            val missionTxt = summarizeMission(ch.optJSONObject("mission"))
            val (title, body) = when (kind) {
                "mandatory_daily" -> Pair(
                    "🔥 MANDATORY DARE from $senderName!",
                    "$missionTxt · You have $deadlineMins min to finish or your apps get locked!"
                )
                "uno_reverse" -> Pair(
                    "⚡ UNO REVERSE from $senderName!",
                    "$missionTxt · Mandatory payback — finish within $deadlineMins min!"
                )
                "live_duel" -> Pair(
                    "⚔️ 1v1 LIVE DUEL from $senderName!",
                    if (status == "active") "$missionTxt · Duel is LIVE — beat $senderName within $deadlineMins min!"
                    else "$missionTxt · Open WakeRace to accept & race!"
                )
                else -> Pair(
                    "⚡ Dare Offer from $senderName",
                    "$missionTxt ($deadlineMins min deadline) · Tap to Accept, Counter or Decline."
                )
            }
            postNotification(context, id.hashCode(), title, body, "dares")
        }

        val incomingReqs = hub.optJSONArray("incoming_requests") ?: JSONArray()
        for (i in 0 until incomingReqs.length()) {
            val req = incomingReqs.optJSONObject(i) ?: continue
            val reqId = req.optString("id")
            val fromName = req.optString("from_display_name", "Someone")
            val key = "req:$reqId"
            if (reqId.isBlank() || seen.contains(key)) continue
            seen.add(key)
            changed = true
            postNotification(
                context,
                reqId.hashCode(),
                "👋 New Friend Request",
                "$fromName wants to add you on WakeRace. Tap to accept!",
                "friends"
            )
        }

        if (changed) {
            // Keep bounded to most recent 150 keys
            val trimmed = if (seen.size > 150) seen.toList().takeLast(150).toSet() else seen
            prefs.edit().putStringSet("seen_dare_keys", trimmed).apply()
        }
    }

    private fun parseIsoToEpochMs(iso: String?): Long {
        if (iso.isNullOrBlank()) return 0L
        val cleaned = iso.replace(Regex("\\.\\d+"), "")
        val formats = listOf(
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ssXXX"
        )
        for (fmt in formats) {
            try {
                val sdf = SimpleDateFormat(fmt, Locale.US)
                sdf.timeZone = TimeZone.getTimeZone("UTC")
                val d = sdf.parse(cleaned)
                if (d != null) return d.time
            } catch (_: Exception) {}
        }
        return 0L
    }

    private fun checkActivePunishments(context: Context, serverUrl: String, token: String) {
        val raw = httpGetJson("$serverUrl/api/punishments/active", token) ?: return
        val arr = JSONArray(raw)
        if (arr.length() == 0) return

        val prefs = context.getSharedPreferences("wakerace_prefs", Context.MODE_PRIVATE)
        val startedPuns = HashSet(prefs.getStringSet("bg_started_punishments", emptySet()) ?: emptySet())
        var changed = false

        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val id = item.optString("id")
            val status = item.optString("status")
            if (id.isBlank() || status != "active" || startedPuns.contains(id)) continue

            val cfg = item.optJSONObject("config") ?: continue
            val type = cfg.optString("type")
            val untilMs = parseIsoToEpochMs(item.optString("expires_at", null))

            val pkgs = ArrayList<String>()
            if (type == "phone_lockdown") {
                pkgs.add("*")
            } else if (type == "app_block") {
                val apps = cfg.optJSONArray("apps") ?: JSONArray()
                for (j in 0 until apps.length()) {
                    val pkg = apps.optJSONObject(j)?.optString("android_package")
                    if (!pkg.isNullOrBlank()) pkgs.add(pkg)
                }
            }
            if (pkgs.isEmpty()) continue

            startedPuns.add(id)
            changed = true

            val svc = Intent(context, AppBlockerService::class.java).apply {
                action = AppBlockerService.ACTION_START_BLOCK
                putExtra("punishmentId", id)
                putStringArrayListExtra("packages", pkgs)
                putExtra("untilEpochMs", untilMs)
                putExtra("redemptionLabel", "Start Redemption to Unlock")
            }
            ContextCompat.startForegroundService(context, svc)

            postNotification(
                context,
                ("pun:$id").hashCode(),
                "🔒 Punishment Active!",
                if (type == "phone_lockdown") "You missed a dare deadline — your phone is locked until redeemed!"
                else "You missed a dare deadline — blocked apps are now locked until redeemed!",
                "penalties"
            )
        }

        if (changed) {
            prefs.edit().putStringSet("bg_started_punishments", startedPuns).apply()
        }
    }
}
