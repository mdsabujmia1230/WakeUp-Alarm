package expo.modules.wakeupalarm

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.util.Calendar

private const val PREFS = "wakeup_alarm_native"
private const val CHANNEL_ID = "alarm-ring-v5"
private const val APP_VERSION = "1.0.3"
private const val NOTIF_ID = 42001

data class AlarmSpec(
  val id: String,
  val triggerAtMs: Long,
  val label: String,
  val tone: String,
  val customUri: String,
  val vibrate: Boolean,
  val gradual: Boolean,
  val snoozeCount: Int,
  val maxSnoozes: Int,
  val snoozeMinutes: Int,
  val wakeUpReRing: Boolean,
  val repeatDaysCsv: String,
  val hour: Int,
  val minute: Int
) {
  fun toJson(): String = JSONObject().apply {
    put("id", id); put("triggerAtMs", triggerAtMs); put("label", label)
    put("tone", tone); put("customUri", customUri); put("vibrate", vibrate)
    put("gradual", gradual); put("snoozeCount", snoozeCount)
    put("maxSnoozes", maxSnoozes); put("snoozeMinutes", snoozeMinutes)
    put("wakeUpReRing", wakeUpReRing); put("repeatDaysCsv", repeatDaysCsv)
    put("hour", hour); put("minute", minute)
  }.toString()

  companion object {
    fun fromJson(raw: String): AlarmSpec? = try {
      val o = JSONObject(raw)
      AlarmSpec(
        o.optString("id"), o.optLong("triggerAtMs"), o.optString("label", "Alarm"),
        o.optString("tone", "alarm"), o.optString("customUri"), o.optBoolean("vibrate", true),
        o.optBoolean("gradual", true), o.optInt("snoozeCount"), o.optInt("maxSnoozes", 3),
        o.optInt("snoozeMinutes", 5), o.optBoolean("wakeUpReRing"),
        o.optString("repeatDaysCsv"), o.optInt("hour", 7), o.optInt("minute", 0)
      )
    } catch (e: Exception) { null }
  }
}

object AlarmStore {
  fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(ctx: Context, spec: AlarmSpec) {
    prefs(ctx).edit().putString("spec:${spec.id}", spec.toJson()).apply()
  }

  fun remove(ctx: Context, id: String) {
    prefs(ctx).edit().remove("spec:$id").apply()
  }

  fun all(ctx: Context): List<AlarmSpec> =
    prefs(ctx).all.entries
      .filter { it.key.startsWith("spec:") }
      .mapNotNull { (it.value as? String)?.let(AlarmSpec::fromJson) }

  fun setPending(ctx: Context, spec: AlarmSpec) {
    prefs(ctx).edit().putString("pending", spec.toJson()).apply()
  }

  fun pending(ctx: Context): AlarmSpec? =
    prefs(ctx).getString("pending", null)?.let(AlarmSpec::fromJson)

  fun clearPending(ctx: Context) {
    prefs(ctx).edit().remove("pending").apply()
  }

  fun log(ctx: Context, event: String) {
    try {
      val fmt = java.text.SimpleDateFormat("MM-dd HH:mm:ss", java.util.Locale.US)
      val line = fmt.format(java.util.Date()) + " " + event
      val prev = prefs(ctx).getString("ringlog", "") ?: ""
      val lines = (prev.split("\n").filter { it.isNotBlank() } + line).takeLast(8)
      prefs(ctx).edit().putString("ringlog", lines.joinToString("\n")).apply()
    } catch (e: Exception) { }
  }

  fun ringLog(ctx: Context): String = prefs(ctx).getString("ringlog", "") ?: ""
}

object AlarmScheduler {
  private fun pendingIntent(ctx: Context, spec: AlarmSpec): PendingIntent {
    val intent = Intent(ctx, AlarmReceiver::class.java).apply {
      action = "com.sabuj.wakeupalarm.ALARM_FIRE"
      putExtra("spec", spec.toJson())
    }
    return PendingIntent.getBroadcast(
      ctx, spec.id.hashCode(), intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun schedule(ctx: Context, spec: AlarmSpec) {
    AlarmStore.save(ctx, spec)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val showIntent = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      PendingIntent.getActivity(ctx, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    // setAlarmClock: exact, exempt from Doze and OEM battery deferral,
    // shows next-alarm icon in status bar. This is THE alarm API.
    try {
      am.setAlarmClock(AlarmManager.AlarmClockInfo(spec.triggerAtMs, showIntent), pendingIntent(ctx, spec))
    } catch (e: SecurityException) {
      // Exact-alarm permission revoked: still fire, as close as allowed.
      try {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, spec.triggerAtMs, pendingIntent(ctx, spec))
      } catch (e2: SecurityException) {
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, spec.triggerAtMs, pendingIntent(ctx, spec))
      }
    }
  }

  fun cancel(ctx: Context, id: String) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = Intent(ctx, AlarmReceiver::class.java).apply {
      action = "com.sabuj.wakeupalarm.ALARM_FIRE"
    }
    val pi = PendingIntent.getBroadcast(
      ctx, id.hashCode(), intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (pi != null) { am.cancel(pi); pi.cancel() }
    AlarmStore.remove(ctx, id)
  }

  /** Next repeat occurrence strictly after [fromMs], or null for once alarms. */
  fun nextRepeat(spec: AlarmSpec, fromMs: Long): AlarmSpec? {
    val days = spec.repeatDaysCsv.split(",").mapNotNull { it.trim().toIntOrNull() }
    if (days.isEmpty()) return null
    for (add in 0..7) {
      val cal = Calendar.getInstance().apply {
        timeInMillis = fromMs
        add(Calendar.DAY_OF_YEAR, add)
        set(Calendar.HOUR_OF_DAY, spec.hour)
        set(Calendar.MINUTE, spec.minute)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      // Calendar.DAY_OF_WEEK: 1=Sun..7=Sat; our days: 0=Sun..6=Sat
      if (cal.timeInMillis > fromMs && days.contains(cal.get(Calendar.DAY_OF_WEEK) - 1)) {
        return spec.copy(triggerAtMs = cal.timeInMillis, snoozeCount = 0, wakeUpReRing = false)
      }
    }
    return null
  }
}

fun ensureAlarmChannel(ctx: Context) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
  val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  if (nm.getNotificationChannel(CHANNEL_ID) != null) return
  val channel = NotificationChannel(CHANNEL_ID, "Alarms", NotificationManager.IMPORTANCE_MAX).apply {
    description = "Wake-up alarms"
    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    setBypassDnd(true)
    // Sound + vibration come from the ring service (looping, ramped),
    // so the notification itself stays silent to avoid doubling.
    setSound(null, null)
    enableVibration(true)
    vibrationPattern = longArrayOf(0, 600, 300, 600)
  }
  nm.createNotificationChannel(channel)
}

fun buildRingNotification(ctx: Context, spec: AlarmSpec): Notification {
  ensureAlarmChannel(ctx)
  val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply {
    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
  }
  val fullScreenPi = PendingIntent.getActivity(
    ctx, 9101, launch,
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
  val builder = NotificationCompat.Builder(ctx, CHANNEL_ID)
    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
    .setContentTitle("⏰ " + spec.label.ifBlank { "Alarm" })
    .setContentText("WakeUp Alarm v$APP_VERSION ringing — tap to open, or Dismiss")
    .setCategory(NotificationCompat.CATEGORY_ALARM)
    .setPriority(NotificationCompat.PRIORITY_MAX)
    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
    .setOngoing(true)
    .setAutoCancel(false)
    .setContentIntent(fullScreenPi)
    // THE missing piece: wakes screen and launches ringing UI over lock screen.
    .setFullScreenIntent(fullScreenPi, true)
  if (spec.maxSnoozes == 0 || spec.snoozeCount < spec.maxSnoozes) {
    val snoozeIntent = Intent(ctx, AlarmActionReceiver::class.java).apply {
      action = "com.sabuj.wakeupalarm.SNOOZE"
      putExtra("spec", spec.toJson())
    }
    val snoozePi = PendingIntent.getBroadcast(
      ctx, 9102, snoozeIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    builder.addAction(android.R.drawable.ic_lock_idle_alarm, "Snooze ${spec.snoozeMinutes} min", snoozePi)
  }
  // Dismiss must ALWAYS be reachable from the notification itself, even if
  // the full-screen intent is not granted or the app fails to open.
  val dismissIntent = Intent(ctx, AlarmActionReceiver::class.java).apply {
    action = "com.sabuj.wakeupalarm.DISMISS"
    putExtra("spec", spec.toJson())
  }
  val dismissPi = PendingIntent.getBroadcast(
    ctx, 9103, dismissIntent,
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
  builder.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Dismiss", dismissPi)
  return builder.build()
}

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val spec = intent.getStringExtra("spec")?.let(AlarmSpec::fromJson) ?: return
    AlarmStore.setPending(context, spec)
    // Repeat alarms: immediately arm the next occurrence so a missed
    // dismiss / killed app can never lose tomorrow's alarm.
    val next = AlarmScheduler.nextRepeat(spec, System.currentTimeMillis())
    if (next != null) AlarmScheduler.schedule(context, next)
    else if (!spec.wakeUpReRing) AlarmStore.remove(context, spec.id)
    // Post the notification DIRECTLY first. Previously it only existed as
    // the foreground-service notification: if starting the service was
    // blocked/threw on the device, no notification ever appeared and the
    // ringing alarm could not be stopped from outside the app.
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val notifEnabled = nm.areNotificationsEnabled()
    var posted = false
    try {
      nm.notify(NOTIF_ID, buildRingNotification(context, spec))
      posted = nm.activeNotifications.any { it.id == NOTIF_ID }
    } catch (e: Exception) { }
    AlarmStore.log(context, "fire id=${spec.id} notifEnabled=$notifEnabled posted=$posted fullScreen=${if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true}")
    val canFullScreen = Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()
    if (!notifEnabled || !posted || !canFullScreen) {
      // No visible notification = no stop path. Try launching the app
      // directly; setAlarmClock receivers are exempt from most background
      // activity launch restrictions. Service also auto-stops sooner.
      try {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
          putExtra("ringing", true)
        }
        if (launch != null) context.startActivity(launch)
        AlarmStore.log(context, "direct activity launch attempted")
      } catch (e: Exception) {
        AlarmStore.log(context, "direct launch failed: ${e.javaClass.simpleName}")
      }
    }
    val service = Intent(context, AlarmRingService::class.java).apply {
      putExtra("spec", spec.toJson())
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service)
      else context.startService(service)
    } catch (e: Exception) {
      AlarmStore.log(context, "service start failed: ${e.javaClass.simpleName}")
      // Notification above stays visible with Snooze/Dismiss actions.
    }
  }
}

class AlarmActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val spec = intent.getStringExtra("spec")?.let(AlarmSpec::fromJson) ?: return
    AlarmStore.log(context, "action ${intent.action?.substringAfterLast('.')} id=${spec.id}")
    context.stopService(Intent(context, AlarmRingService::class.java))
    AlarmStore.clearPending(context)
    try {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.cancel(NOTIF_ID)
    } catch (e: Exception) { }
    if (intent.action == "com.sabuj.wakeupalarm.SNOOZE") {
      val snoozed = spec.copy(
        id = if (spec.id.endsWith("-snooze")) spec.id else "${spec.id}-snooze",
        triggerAtMs = System.currentTimeMillis() + spec.snoozeMinutes * 60_000L,
        snoozeCount = spec.snoozeCount + 1,
        repeatDaysCsv = ""
      )
      AlarmScheduler.schedule(context, snoozed)
    }
  }
}

class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val now = System.currentTimeMillis()
    for (spec in AlarmStore.all(context)) {
      when {
        spec.triggerAtMs > now -> AlarmScheduler.schedule(context, spec)
        else -> {
          // Missed while off: repeat alarms roll to next occurrence,
          // once alarms that passed are dropped (JS resync on open).
          val next = AlarmScheduler.nextRepeat(spec, now)
          if (next != null) AlarmScheduler.schedule(context, next)
          else AlarmStore.remove(context, spec.id)
        }
      }
    }
  }
}

class AlarmRingService : Service() {
  private var player: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val handler = Handler(Looper.getMainLooper())
  private var rampRunnable: Runnable? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // START_STICKY restart after process death delivers a null intent:
    // recover the ringing alarm from the pending store instead of dying.
    val spec = intent?.getStringExtra("spec")?.let(AlarmSpec::fromJson)
      ?: AlarmStore.pending(this)
    if (spec == null) { stopSelf(); return START_NOT_STICKY }
    val notification = buildRingNotification(this, spec)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(NOTIF_ID, notification)
      }
    } catch (e: Exception) {
      try {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, notification)
      } catch (e2: Exception) { }
    }
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "WakeUpAlarm:ring").apply {
      setReferenceCounted(false); acquire(15 * 60_000L)
    }
    startSound(spec)
    if (spec.vibrate || spec.tone == "none") startVibration()
    // Failsafe: NEVER ring forever without a stop path. If notifications
    // are disabled the user may have no visible Dismiss, so stop in 2 min;
    // otherwise cap ringing at 10 minutes.
    val nm2 = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val capMs = if (nm2.areNotificationsEnabled()) 10 * 60_000L else 2 * 60_000L
    handler.postDelayed({
      AlarmStore.log(this, "auto-stop after ${capMs / 60000}min (notifEnabled=${nm2.areNotificationsEnabled()})")
      AlarmStore.clearPending(this)
      try { nm2.cancel(NOTIF_ID) } catch (e: Exception) { }
      stopSelf()
    }, capMs)
    return START_STICKY
  }

  private fun startSound(spec: AlarmSpec) {
    if (spec.tone == "none") return
    // Raise alarm-stream volume: a quiet alarm stream was a reported bug.
    val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    val target = (max * 0.85).toInt().coerceAtLeast(1)
    if (am.getStreamVolume(AudioManager.STREAM_ALARM) < target) {
      try { am.setStreamVolume(AudioManager.STREAM_ALARM, target, 0) } catch (e: Exception) { }
    }
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val mp = MediaPlayer()
    var prepared = false
    // 1) custom file, 2) bundled tone raw resource, 3) system alarm ringtone
    if (spec.customUri.isNotBlank()) {
      try { mp.setDataSource(this, Uri.parse(spec.customUri)); prepared = true } catch (e: Exception) { }
    }
    if (!prepared) {
      val resName = when (spec.tone) {
        "bell" -> "tone_bell"; "gentle" -> "tone_gentle"; "urgent" -> "tone_urgent"; else -> "alarm"
      }
      val resId = resources.getIdentifier(resName, "raw", packageName)
      if (resId != 0) {
        try {
          val afd = resources.openRawResourceFd(resId)
          mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
          afd.close(); prepared = true
        } catch (e: Exception) { }
      }
    }
    if (!prepared) {
      val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      try { mp.setDataSource(this, uri) } catch (e: Exception) { return }
    }
    try {
      mp.setAudioAttributes(attrs)
      mp.isLooping = true
      // Gradual but audible fast: start 40%, full within ~8 seconds.
      var vol = if (spec.gradual) 0.4f else 1f
      mp.setVolume(vol, vol)
      mp.prepare()
      mp.start()
      player = mp
      if (spec.gradual) {
        rampRunnable = object : Runnable {
          override fun run() {
            vol = minOf(1f, vol + 0.075f)
            try { mp.setVolume(vol, vol) } catch (e: Exception) { }
            if (vol < 1f) handler.postDelayed(this, 1000)
          }
        }
        handler.postDelayed(rampRunnable!!, 1000)
      }
    } catch (e: Exception) { }
  }

  private fun startVibration() {
    val pattern = longArrayOf(0, 600, 300, 600, 300)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          v.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
          @Suppress("DEPRECATION") v.vibrate(pattern, 0)
        }
      }
    } catch (e: Exception) { }
  }

  override fun onDestroy() {
    rampRunnable?.let { handler.removeCallbacks(it) }
    try { player?.stop() } catch (e: Exception) { }
    try { player?.release() } catch (e: Exception) { }
    player = null
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator.cancel()
      } else {
        @Suppress("DEPRECATION")
        (getSystemService(Context.VIBRATOR_SERVICE) as Vibrator).cancel()
      }
    } catch (e: Exception) { }
    try { if (wakeLock?.isHeld == true) wakeLock?.release() } catch (e: Exception) { }
    super.onDestroy()
  }
}

class WakeUpAlarmModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WakeUpAlarmNative")

    AsyncFunction("schedule") { spec: Map<String, Any?> ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      fun str(k: String) = spec[k] as? String ?: ""
      fun num(k: String) = (spec[k] as? Number)?.toDouble() ?: 0.0
      fun bool(k: String) = spec[k] as? Boolean ?: false
      AlarmScheduler.schedule(ctx, AlarmSpec(
        str("id"), num("triggerAtMs").toLong(), str("label"), str("tone"),
        str("customUri"), bool("vibrate"), bool("gradual"),
        num("snoozeCount").toInt(), num("maxSnoozes").toInt(),
        num("snoozeMinutes").toInt(), bool("wakeUpReRing"),
        str("repeatDaysCsv"), num("hour").toInt(), num("minute").toInt()
      ))
      null
    }

    AsyncFunction("cancel") { id: String ->
      appContext.reactContext?.let { AlarmScheduler.cancel(it, id) }
      null
    }

    AsyncFunction("stopRinging") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      ctx.stopService(Intent(ctx, AlarmRingService::class.java))
      AlarmStore.clearPending(ctx)
      try {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NOTIF_ID)
      } catch (e: Exception) { }
      null
    }

    AsyncFunction("getPendingRing") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      AlarmStore.pending(ctx)?.let {
        mapOf(
          "alarmId" to it.id, "snoozeCount" to it.snoozeCount,
          "wakeUpReRing" to it.wakeUpReRing, "label" to it.label
        )
      }
    }

    AsyncFunction("clearPendingRing") {
      appContext.reactContext?.let { AlarmStore.clearPending(it) }
      null
    }

    AsyncFunction("canUseFullScreenIntent") {
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < 34) return@AsyncFunction true
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.canUseFullScreenIntent()
    }

    AsyncFunction("openFullScreenIntentSettings") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      if (Build.VERSION.SDK_INT >= 34) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
          data = Uri.parse("package:${ctx.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try { ctx.startActivity(intent) } catch (e: Exception) { }
      }
      null
    }

    AsyncFunction("isIgnoringBatteryOptimizations") {
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      pm.isIgnoringBatteryOptimizations(ctx.packageName)
    }

    AsyncFunction("requestIgnoreBatteryOptimizations") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
        data = Uri.parse("package:${ctx.packageName}")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try { ctx.startActivity(intent) } catch (e: Exception) { }
      null
    }

    AsyncFunction("getDiagnostics") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      ensureAlarmChannel(ctx)
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      val now = System.currentTimeMillis()
      val next = AlarmStore.all(ctx).filter { it.triggerAtMs > now }.minByOrNull { it.triggerAtMs }
      val pkg = try { ctx.packageManager.getPackageInfo(ctx.packageName, 0) } catch (e: Exception) { null }
      mapOf(
        "versionName" to (pkg?.versionName ?: APP_VERSION),
        "versionCode" to (if (Build.VERSION.SDK_INT >= 28) (pkg?.longVersionCode ?: 0L).toInt() else @Suppress("DEPRECATION") (pkg?.versionCode ?: 0)),
        "sdkInt" to Build.VERSION.SDK_INT,
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
        "notificationsEnabled" to nm.areNotificationsEnabled(),
        "postNotificationsGranted" to (Build.VERSION.SDK_INT < 33 ||
          ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED),
        "channelImportance" to (nm.getNotificationChannel(CHANNEL_ID)?.importance ?: -1),
        "canFullScreen" to (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()),
        "exactAlarm" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
          ctx.checkSelfPermission("android.permission.USE_EXACT_ALARM") == PackageManager.PERMISSION_GRANTED ||
          am.canScheduleExactAlarms()),
        "batteryUnrestricted" to pm.isIgnoringBatteryOptimizations(ctx.packageName),
        "pendingRingId" to (AlarmStore.pending(ctx)?.id ?: ""),
        "nextAlarmMs" to (next?.triggerAtMs?.toDouble() ?: 0.0),
        "ringLog" to AlarmStore.ringLog(ctx)
      )
    }

    AsyncFunction("openNotificationSettings") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
        putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try { ctx.startActivity(intent) } catch (e: Exception) { }
      null
    }

    AsyncFunction("hasExactAlarmPermission") {
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction true
      if (ctx.checkSelfPermission("android.permission.USE_EXACT_ALARM") == PackageManager.PERMISSION_GRANTED) {
        return@AsyncFunction true
      }
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      am.canScheduleExactAlarms()
    }
  }
}
