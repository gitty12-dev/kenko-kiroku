package io.github.gitty12dev.kenkokiroku

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * 健康記録の画面（JavaScript）から Health Connect を読むための小さな橋渡し。
 * 読むだけで、Health Connect に書き込むことはしない。
 * JavaScript からは window.Capacitor.Plugins.KenkoHealth として呼ぶ。
 */
@CapacitorPlugin(name = "KenkoHealth")
class KenkoHealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val provider = "com.google.android.apps.healthdata"

    private val permMap = linkedMapOf(
        "weight" to HealthPermission.getReadPermission(WeightRecord::class),
        "steps" to HealthPermission.getReadPermission(StepsRecord::class),
        "exercise" to HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        "sleep" to HealthPermission.getReadPermission(SleepSessionRecord::class),
    )
    private val historyPerm = "android.permission.health.READ_HEALTH_DATA_HISTORY"
    private val contract = PermissionController.createRequestPermissionResultContract()

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    private fun sdkStatus(): Int = HealthConnectClient.getSdkStatus(context, provider)
    private fun client(): HealthConnectClient = HealthConnectClient.getOrCreate(context, provider)

    private fun grantedNames(granted: Set<String>): JSArray {
        val a = JSArray()
        for ((name, p) in permMap) if (granted.contains(p)) a.put(name)
        if (granted.contains(historyPerm)) a.put("history")
        return a
    }

    /** 使えるかどうかと、許可された種類 */
    @PluginMethod
    fun status(call: PluginCall) {
        val st = sdkStatus()
        val r = JSObject()
        r.put("available", st == HealthConnectClient.SDK_AVAILABLE)
        r.put("needsUpdate", st == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
        if (st != HealthConnectClient.SDK_AVAILABLE) {
            r.put("granted", JSArray()); call.resolve(r); return
        }
        scope.launch {
            try {
                val g = client().permissionController.getGrantedPermissions()
                r.put("granted", grantedNames(g)); call.resolve(r)
            } catch (e: Exception) {
                call.reject("Health Connect の状態を読めませんでした: " + e.message)
            }
        }
    }

    /** Health Connect の許可画面を開く */
    @PluginMethod
    fun requestPermissions(call: PluginCall) {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect が使えません"); return
        }
        val perms = permMap.values.toMutableSet()
        perms.add(historyPerm)
        val intent = contract.createIntent(context, perms)
        startActivityForResult(call, intent, "onPermissionResult")
    }

    @ActivityCallback
    private fun onPermissionResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        // 画面の結果より、実際に許可されている内容を読み直して返す
        scope.launch {
            try {
                val g = client().permissionController.getGrantedPermissions()
                val r = JSObject(); r.put("granted", grantedNames(g)); call.resolve(r)
            } catch (e: Exception) {
                call.reject("許可の状態を読めませんでした: " + e.message)
            }
        }
    }

    /** Health Connect の設定画面を開く（許可の変更用） */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val action = if (Build.VERSION.SDK_INT >= 34) "android.health.connect.action.MANAGE_HEALTH_PERMISSIONS"
        else "androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"
        try {
            val i = Intent(action)
            if (Build.VERSION.SDK_INT >= 34) i.putExtra(Intent.EXTRA_PACKAGE_NAME, context.packageName)
            activity.startActivity(i)
        } catch (e: Exception) {
            try {
                activity.startActivity(Intent("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"))
            } catch (e2: Exception) {
                val i = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$provider"))
                try { activity.startActivity(i) } catch (_: Exception) {}
            }
        }
        call.resolve()
    }

    /**
     * from〜to（端末の時刻での日付 YYYY-MM-DD、両端を含む）の日ごとの値を返す。
     * days: [{d, w, wt, st, exm, exn, sl}]
     *   w: その日の最後に量った体重(kg) / wt: その時刻(ミリ秒)
     *   st: 歩数 / exm: 運動の分数（重なりは Health Connect が除く）/ exn: 運動の回数
     *   sl: 睡眠の分数（起きた日に数える）
     */
    @PluginMethod
    fun readDays(call: PluginCall) {
        val fromS = call.getString("from"); val toS = call.getString("to")
        val from: LocalDate; val to: LocalDate
        try {
            from = LocalDate.parse(fromS); to = LocalDate.parse(toS)
        } catch (e: Exception) {
            call.reject("日付の形が正しくありません"); return
        }
        if (to.isBefore(from) || from.plusDays(400).isBefore(to)) {
            call.reject("期間が正しくありません"); return
        }
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect が使えません"); return
        }
        scope.launch {
            try {
                val c = client()
                val granted = c.permissionController.getGrantedPermissions()
                val zone = ZoneId.systemDefault()
                val startLdt = from.atStartOfDay()
                val endLdt = to.plusDays(1).atStartOfDay()
                val startI = startLdt.atZone(zone).toInstant()
                val endI = endLdt.atZone(zone).toInstant()
                val days = sortedMapOf<String, JSObject>()
                fun day(d: LocalDate): JSObject = days.getOrPut(d.toString()) { JSObject().put("d", d.toString()) }
                val errors = JSArray()

                if (granted.contains(permMap["steps"])) {
                    try {
                        val res = c.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
                            metrics = setOf(StepsRecord.COUNT_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(startLdt, endLdt),
                            timeRangeSlicer = Period.ofDays(1)))
                        for (r in res) {
                            val n = r.result[StepsRecord.COUNT_TOTAL] ?: continue
                            day(r.startTime.toLocalDate()).put("st", n)
                        }
                    } catch (e: Exception) { errors.put("steps: " + e.message) }
                }

                if (granted.contains(permMap["exercise"])) {
                    try {
                        val res = c.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
                            metrics = setOf(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(startLdt, endLdt),
                            timeRangeSlicer = Period.ofDays(1)))
                        for (r in res) {
                            val du = r.result[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL] ?: continue
                            val m = du.toMinutes()
                            if (m > 0) day(r.startTime.toLocalDate()).put("exm", m)
                        }
                        val cnt = HashMap<LocalDate, Int>()
                        readAll(c, ExerciseSessionRecord::class, startI, endI) { rec ->
                            val off = rec.startZoneOffset ?: zone.rules.getOffset(rec.startTime)
                            val d = rec.startTime.atOffset(off).toLocalDate()
                            cnt[d] = (cnt[d] ?: 0) + 1
                        }
                        for ((d, n) in cnt) day(d).put("exn", n)
                    } catch (e: Exception) { errors.put("exercise: " + e.message) }
                }

                if (granted.contains(permMap["weight"])) {
                    try {
                        val last = HashMap<LocalDate, WeightRecord>()
                        readAll(c, WeightRecord::class, startI, endI) { rec ->
                            val off: ZoneOffset = rec.zoneOffset ?: zone.rules.getOffset(rec.time)
                            val d = rec.time.atOffset(off).toLocalDate()
                            val prev = last[d]
                            if (prev == null || rec.time.isAfter(prev.time)) last[d] = rec
                        }
                        for ((d, rec) in last) {
                            val kg = Math.round(rec.weight.inKilograms * 10.0) / 10.0
                            day(d).put("w", kg).put("wt", rec.time.toEpochMilli())
                        }
                    } catch (e: Exception) { errors.put("weight: " + e.message) }
                }

                if (granted.contains(permMap["sleep"])) {
                    try {
                        // 前の晩から始まった睡眠も入るよう、半日前から読む
                        val sl = HashMap<LocalDate, Long>()
                        readAll(c, SleepSessionRecord::class, startI.minus(Duration.ofHours(18)), endI) { rec ->
                            val off = rec.endZoneOffset ?: zone.rules.getOffset(rec.endTime)
                            val d = rec.endTime.atOffset(off).toLocalDate()
                            if (d.isBefore(from) || d.isAfter(to)) return@readAll
                            val m = Duration.between(rec.startTime, rec.endTime).toMinutes()
                            if (m > 0) sl[d] = (sl[d] ?: 0L) + m
                        }
                        for ((d, m) in sl) day(d).put("sl", m)
                    } catch (e: Exception) { errors.put("sleep: " + e.message) }
                }

                val arr = JSArray()
                for (o in days.values) arr.put(o)
                val r = JSObject()
                r.put("days", arr)
                r.put("granted", grantedNames(granted))
                r.put("errors", errors)
                call.resolve(r)
            } catch (e: Exception) {
                call.reject("Health Connect を読めませんでした: " + e.message)
            }
        }
    }

    /** 書き出し：保存先をえらんでもらい、テキストをファイルに書く（アプリ内ではリンクでのダウンロードができないため） */
    @PluginMethod
    fun saveText(call: PluginCall) {
        val name = call.getString("name") ?: "kenko-kiroku.json"
        if (call.getString("text") == null) { call.reject("内容がありません"); return }
        val i = Intent(Intent.ACTION_CREATE_DOCUMENT)
        i.addCategory(Intent.CATEGORY_OPENABLE)
        i.type = "application/json"
        i.putExtra(Intent.EXTRA_TITLE, name)
        startActivityForResult(call, i, "onSaveResult")
    }

    @ActivityCallback
    private fun onSaveResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (result.resultCode != android.app.Activity.RESULT_OK || uri == null) {
            val r = JSObject(); r.put("saved", false); call.resolve(r); return
        }
        val text = call.getString("text") ?: ""
        scope.launch(Dispatchers.IO) {
            try {
                context.contentResolver.openOutputStream(uri, "wt").use { os ->
                    if (os == null) throw IllegalStateException("保存先を開けません")
                    os.write(text.toByteArray(Charsets.UTF_8))
                }
                val r = JSObject(); r.put("saved", true)
                launch(Dispatchers.Main) { call.resolve(r) }
            } catch (e: Exception) {
                launch(Dispatchers.Main) { call.reject("保存できませんでした: " + e.message) }
            }
        }
    }

    private suspend fun <T : androidx.health.connect.client.records.Record> readAll(
        c: HealthConnectClient,
        type: kotlin.reflect.KClass<T>,
        start: Instant,
        end: Instant,
        each: (T) -> Unit,
    ) {
        var token: String? = null
        var pages = 0
        do {
            val res = c.readRecords(ReadRecordsRequest(
                recordType = type,
                timeRangeFilter = TimeRangeFilter.between(start, end),
                pageSize = 1000,
                pageToken = token))
            for (rec in res.records) each(rec)
            token = res.pageToken
            pages++
        } while (token != null && pages < 50)
    }
}
