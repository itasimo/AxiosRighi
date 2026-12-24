package com.axios.righi.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.axios.righi.BuildConfig
import com.axios.righi.MainActivity
import com.axios.righi.R
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.lang.ref.WeakReference

/** Configurazione passata da JS (src/push/config.ts). */
data class PushConfig(
    val projectId: String,
    val appId: String,
    val apiKey: String,
    val senderId: String,
    val packageName: String,
    val certSha1: String,
    val channelId: String,
) {
    companion object {
        fun parse(json: String): PushConfig {
            val o = JSONObject(json)
            return PushConfig(
                projectId = o.getString("projectId"),
                appId = o.getString("appId"),
                apiKey = o.getString("apiKey"),
                senderId = o.getString("messagingSenderId"),
                packageName = o.getString("androidPackageName"),
                certSha1 = o.getString("androidPackageCertSha1"),
                channelId = o.optString("notificationChannelId", "axios_push"),
            )
        }

        fun load(ctx: Context): PushConfig? =
            PushPrefs.get(ctx).getString("config", null)?.let {
                try { parse(it) } catch (_: Exception) { null }
            }
    }
}

object PushPrefs {
    fun get(ctx: Context) =
        ctx.applicationContext.getSharedPreferences("axios_push", Context.MODE_PRIVATE)
}

/** Interfaccia comune dei due trasporti (FCM / MCS). */
interface PushTransport {
    val source: String
    /** Prepara il trasporto con la configurazione (non blocca). */
    fun init(config: PushConfig)
    /** Token FCM del progetto Axios (bloccante: chiamare fuori dal main thread). */
    fun getToken(): String
    fun deleteToken()
    fun subscribeTopic(topic: String)
    fun unsubscribeTopic(topic: String)
    fun stop()
}

/**
 * Consegna delle notifiche: normalizza il payload (stesso formato di
 * src/push/normalize.ts), evita i doppioni, emette l'evento verso JS e,
 * con l'app non in primo piano, mostra la notifica di sistema.
 */
object PushDispatcher {
    private var ctxRef: WeakReference<ReactApplicationContext>? = null
    @Volatile var foreground = false
    private val seen = object : LinkedHashMap<String, Boolean>(64, 0.75f, true) {
        override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Boolean>?) = size > 64
    }
    private var pendingOpened: JSONObject? = null

    fun attach(ctx: ReactApplicationContext?) {
        ctxRef = ctx?.let { WeakReference(it) }
    }

    private fun fnv(s: String): String {
        var h = -0x7ee3623b // 0x811c9dc5
        for (c in s) { h = h xor c.code; h *= 0x01000193 }
        return "%08x".format(h)
    }

    /** Payload grezzo (chiavi FCM incluse) -> notifica normalizzata. */
    fun normalize(raw: Map<String, String>, messageId: String?, source: String): JSONObject {
        val data = LinkedHashMap<String, String>()
        for ((k, v) in raw) data[k] = v
        // Axios incapsula i dati in additionalData: chiavi riportate in piatto.
        data["additionalData"]?.trim()?.takeIf { it.startsWith("{") }?.let {
            try {
                val o = JSONObject(it)
                for (k in o.keys()) data[k] = o.opt(k)?.toString() ?: ""
            } catch (_: Exception) {}
        }
        val title = data["gcm.notification.title"] ?: data["title"] ?: ""
        // Axios manda solo il titolo; il testo completo e' in hidden_message.
        val body = listOf("gcm.notification.body", "body", "message", "hidden_message")
            .firstNotNullOfOrNull { k -> data[k]?.takeIf { it.isNotBlank() } } ?: ""
        val id = messageId?.takeIf { it.isNotEmpty() }
            ?: data["google.message_id"]
            ?: fnv(data.keys.sorted().joinToString("&") { "$it=${data[it]}" })
        val out = JSONObject()
        out.put("id", id)
        out.put("title", title)
        out.put("body", body)
        out.put("data", JSONObject(data as Map<*, *>))
        out.put("source", source)
        out.put("receivedAt", System.currentTimeMillis())
        data["topic"]?.let { out.put("topic", it) }
        data["customerId"]?.let { out.put("customerId", it) }
        data["userId"]?.let { out.put("userId", it) }
        data["appActions"]?.let { out.put("appActions", it) }
        return out
    }

    fun deliver(ctx: Context, n: JSONObject) {
        synchronized(seen) {
            if (seen.put(n.getString("id"), true) != null) {
                PushLog.add(ctx, n, "doppione")
                return
            }
        }
        // Il topic della scuola arriva a tutti: si mostra solo cio' che
        // riguarda lo studente collegato (stesso controllo di pushService.ts).
        val reason = recipientMismatch(ctx, n)
        if (reason != null) {
            PushLog.add(ctx, n, "scartata: $reason")
            return
        }
        val rc = ctxRef?.get()
        if (rc != null && rc.hasActiveReactInstance()) emit(rc, "AxiosPushNotification", n)
        val d = PushRules.decide(PushPrefs.get(ctx).getString("rules", null), n)
        val shown = !foreground && d.show && show(ctx, n, d.title, d.body)
        PushLog.add(ctx, n, when {
            !d.show -> "disattivata"
            shown -> "mostrata"
            foreground -> "app aperta"
            else -> "senza testo"
        }, d)
    }

    /** Destinatario salvato da JS dopo il login (setRecipient). */
    fun setRecipient(ctx: Context, customerId: String?, userId: String?) {
        PushPrefs.get(ctx).edit()
            .putString("recipient_customer", customerId ?: "")
            .putString("recipient_user", userId ?: "")
            .apply()
    }

    private fun recipientMismatch(ctx: Context, n: JSONObject): String? {
        val p = PushPrefs.get(ctx)
        val cf = p.getString("recipient_customer", "") ?: ""
        val uid = p.getString("recipient_user", "") ?: ""
        val nCf = n.optString("customerId", "")
        val nUid = n.optString("userId", "")
        if (nCf.isNotEmpty() && cf.isNotEmpty() && nCf != cf) return "altra scuola"
        if (nUid.isNotEmpty() && uid.isNotEmpty() && nUid != uid) return "altro studente"
        return null
    }

    private fun show(ctx: Context, n: JSONObject, title: String, body: String): Boolean {
        // Il push e' solo un trigger: senza testo non c'e' nulla da mostrare.
        if (title.isEmpty() && body.isEmpty()) return false
        val cfg = PushConfig.load(ctx)
        val channel = cfg?.channelId ?: "axios_push"
        ensureChannel(ctx, channel, "Notifiche registro", NotificationManager.IMPORTANCE_HIGH)
        val intent = Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("axios_push", n.toString())
        val pi = PendingIntent.getActivity(
            ctx, n.getString("id").hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(ctx, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(if (title.isEmpty()) "Registro" else title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        return try {
            NotificationManagerCompat.from(ctx).notify(n.getString("id").hashCode(), notif)
            true
        } catch (_: SecurityException) { false /* POST_NOTIFICATIONS negato */ }
    }

    fun ensureChannel(ctx: Context, id: String, name: String, importance: Int) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(id) == null) {
            nm.createNotificationChannel(NotificationChannel(id, name, importance))
        }
    }

    /**
     * Notifica toccata dall'utente (extra dell'intent di avvio). Gestisce sia
     * le nostre notifiche (extra "axios_push") sia quelle mostrate dal sistema
     * con il click_action di Axios, che portano i dati del push come extra.
     */
    fun handleOpenIntent(intent: Intent?) {
        intent ?: return
        ctxRef?.get()?.let { c ->
            if (intent.extras?.isEmpty == false) {
                PushLog.event(c, "intent apertura", JSONObject()
                    .put("action", intent.action ?: "")
                    .put("extras", PushLog.bundleToJson(intent.extras)))
            }
        }
        val n: JSONObject = intent.getStringExtra("axios_push")?.let { json ->
            intent.removeExtra("axios_push")
            try { JSONObject(json) } catch (_: Exception) { null }
        } ?: fromSystemNotification(intent) ?: return
        n.put("openedAt", System.currentTimeMillis())
        val rc = ctxRef?.get()
        if (rc != null && rc.hasActiveReactInstance()) emit(rc, "AxiosPushNotificationOpened", n)
        else pendingOpened = n
    }

    private fun fromSystemNotification(intent: Intent): JSONObject? {
        val extras = intent.extras ?: return null
        if (!extras.containsKey("google.message_id") && !extras.containsKey("from")) return null
        val raw = HashMap<String, String>()
        for (k in extras.keySet()) {
            val v = extras.get(k)
            if (v is String) raw[k] = v
        }
        for (k in extras.keySet().toList()) intent.removeExtra(k)
        return normalize(raw, raw["google.message_id"], PushTransportFactory.SOURCE)
    }

    fun flushPending() {
        val n = pendingOpened ?: return
        val rc = ctxRef?.get() ?: return
        pendingOpened = null
        emit(rc, "AxiosPushNotificationOpened", n)
    }

    fun emitToken(token: String) {
        val rc = ctxRef?.get() ?: return
        if (!rc.hasActiveReactInstance()) return
        val m = Arguments.createMap(); m.putString("token", token)
        rc.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("AxiosPushTokenRefresh", m)
    }

    private fun emit(rc: ReactApplicationContext, event: String, n: JSONObject) {
        rc.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, toMap(n))
    }

    private fun toMap(o: JSONObject): WritableMap {
        val m = Arguments.createMap()
        for (k in o.keys()) {
            when (val v = o.get(k)) {
                is JSONObject -> m.putMap(k, toMap(v))
                is Number -> m.putDouble(k, v.toDouble())
                is Boolean -> m.putBoolean(k, v)
                else -> m.putString(k, v.toString())
            }
        }
        return m
    }
}

/**
 * Registro locale delle ultime notifiche ricevute, per capire cosa arriva
 * (anche con l'app chiusa). Letto da JS e copiato nei log dell'app.
 * Build normali: nomi delle chiavi, titolo e testo. Build development
 * (BuildConfig.VERBOSE_LOG): payload completo, inviato subito al worker.
 */
object PushLog {
    private const val KEY = "recent_log"
    private val MAX = if (BuildConfig.VERBOSE_LOG) 200 else 30

    fun add(ctx: Context, n: JSONObject, outcome: String, d: PushRules.Decision? = null) {
        try {
            val data = n.optJSONObject("data")
            val keys = data?.keys()?.asSequence()?.filterNot { it.startsWith("google.") }?.sorted()?.toList()
            val e = JSONObject()
                .put("at", System.currentTimeMillis())
                .put("kind", "notifica")
                .put("source", n.optString("source"))
                .put("outcome", outcome)
                .put("tipo", d?.type ?: "")
                .put("titoloMostrato", d?.title ?: "")
                .put("title", n.optString("title"))
                .put("body", if (BuildConfig.VERBOSE_LOG) n.optString("body") else n.optString("body").take(200))
                .put("topic", n.has("topic"))
                .put("hasUserId", n.optString("userId").isNotEmpty())
                .put("hasCustomerId", n.optString("customerId").isNotEmpty())
                .put("appActions", if (BuildConfig.VERBOSE_LOG) n.optString("appActions") else n.optString("appActions").take(300))
                .put("keys", keys?.joinToString(",") ?: "")
            if (BuildConfig.VERBOSE_LOG) {
                e.put("payload", n)
                e.put("recipient", recipient(ctx))
            }
            store(ctx, e)
            android.util.Log.i("AxiosPush", "notifica: $outcome (${n.optString("source")})" +
                if (BuildConfig.VERBOSE_LOG) " $n" else "")
            if (BuildConfig.VERBOSE_LOG) DevUpload.send(ctx, "push", "notifica $outcome", e)
        } catch (_: Exception) {}
    }

    /** Evento nativo qualsiasi (solo build development). */
    fun event(ctx: Context, name: String, detail: Any?) {
        if (!BuildConfig.VERBOSE_LOG) return
        try {
            val e = JSONObject()
                .put("at", System.currentTimeMillis())
                .put("kind", name)
                .put("detail", detail ?: JSONObject.NULL)
            store(ctx, e)
            android.util.Log.i("AxiosPush", "evento $name: $detail")
            DevUpload.send(ctx, "push", name, e)
        } catch (_: Exception) {}
    }

    fun bundleToJson(b: android.os.Bundle?): JSONObject {
        val o = JSONObject()
        if (b == null) return o
        for (k in b.keySet()) {
            @Suppress("DEPRECATION")
            val v = b.get(k)
            o.put(k, when (v) {
                null -> JSONObject.NULL
                is android.os.Bundle -> bundleToJson(v)
                is String, is Number, is Boolean -> v
                else -> v.toString()
            })
        }
        return o
    }

    private fun recipient(ctx: Context): JSONObject {
        val p = PushPrefs.get(ctx)
        return JSONObject()
            .put("customerId", p.getString("recipient_customer", "") ?: "")
            .put("userId", p.getString("recipient_user", "") ?: "")
    }

    private fun store(ctx: Context, e: JSONObject) = synchronized(this) {
        val p = PushPrefs.get(ctx)
        val arr = try { org.json.JSONArray(p.getString(KEY, "[]")) } catch (_: Exception) { org.json.JSONArray() }
        arr.put(e)
        val out = org.json.JSONArray()
        val from = maxOf(0, arr.length() - MAX)
        for (i in from until arr.length()) out.put(arr.get(i))
        p.edit().putString(KEY, out.toString()).apply()
    }

    /** Restituisce e svuota il registro. */
    fun drain(ctx: Context): String = synchronized(this) {
        val p = PushPrefs.get(ctx)
        val s = p.getString(KEY, "[]") ?: "[]"
        p.edit().remove(KEY).apply()
        s
    }
}

/**
 * Build development: invio immediato dei log nativi al worker (/logs, con
 * dev=true), anche con l'app chiusa. Indirizzo e chiave arrivano da JS
 * (setLogEndpoint) e restano salvati. Gli invii falliti vengono ritentati
 * al successivo.
 */
object DevUpload {
    private const val PENDING = "dev_pending"
    private val io = java.util.concurrent.Executors.newSingleThreadExecutor()

    fun setEndpoint(ctx: Context, url: String?, key: String?) {
        PushPrefs.get(ctx).edit().putString("log_url", url ?: "").putString("log_key", key ?: "").apply()
    }

    fun send(ctx: Context, title: String, message: String, payload: JSONObject) {
        if (!BuildConfig.VERBOSE_LOG) return
        val app = ctx.applicationContext
        val now = System.currentTimeMillis()
        val report = JSONObject()
            .put("id", "dev-n-" + java.lang.Long.toString(now, 36) + "-" +
                java.lang.Long.toString((Math.random() * 1e9).toLong(), 36))
            .put("createdAt", now)
            .put("dev", true)
            .put("title", title)
            .put("message", message)
            .put("context", "nativo")
            .put("environment", JSONObject()
                .put("platform", "android")
                .put("package", app.packageName)
                .put("version", versionName(app))
                .put("transport", PushTransportFactory.SOURCE)
                .put("model", Build.MANUFACTURER + " " + Build.MODEL)
                .put("sdk", Build.VERSION.SDK_INT))
            .put("native", payload)
        io.execute { flush(app, report) }
    }

    private fun versionName(ctx: Context): String = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: ""
    } catch (_: Exception) { "" }

    private fun flush(ctx: Context, newReport: JSONObject) {
        val p = PushPrefs.get(ctx)
        val url = p.getString("log_url", "") ?: ""
        val key = p.getString("log_key", "") ?: ""
        val queue = try { org.json.JSONArray(p.getString(PENDING, "[]")) } catch (_: Exception) { org.json.JSONArray() }
        queue.put(newReport)
        val failed = org.json.JSONArray()
        for (i in 0 until queue.length()) {
            val r = queue.getJSONObject(i)
            if (url.isEmpty() || !post(url, key, r)) failed.put(r)
        }
        val keep = org.json.JSONArray()
        for (i in maxOf(0, failed.length() - 100) until failed.length()) keep.put(failed.get(i))
        p.edit().putString(PENDING, keep.toString()).apply()
    }

    private fun post(url: String, key: String, report: JSONObject): Boolean = try {
        val c = java.net.URL(url.trimEnd('/') + "/logs").openConnection() as java.net.HttpURLConnection
        c.requestMethod = "POST"
        c.connectTimeout = 15000
        c.readTimeout = 30000
        c.doOutput = true
        c.setRequestProperty("content-type", "application/json")
        c.setRequestProperty("x-log-key", key)
        c.outputStream.use { it.write(report.toString().toByteArray()) }
        val code = c.responseCode
        c.disconnect()
        // 4xx (tranne 408/429) non riuscira' mai: si scarta.
        code in 200..299 || (code in 400..499 && code != 408 && code != 429)
    } catch (_: Exception) { false }
}

/** Logcat di questo processo (build development). */
object DevLogcat {
    private var lastDump = 0.0

    fun dump(): String {
        if (!BuildConfig.VERBOSE_LOG) return ""
        return try {
            val pid = android.os.Process.myPid().toString()
            val args = mutableListOf("logcat", "-d", "-v", "epoch", "--pid=$pid")
            if (lastDump > 0) { args.add("-T"); args.add("%.3f".format(java.util.Locale.US, lastDump)) }
            lastDump = System.currentTimeMillis() / 1000.0
            val proc = Runtime.getRuntime().exec(args.toTypedArray())
            val text = proc.inputStream.bufferedReader().readText()
            proc.waitFor()
            // Ultimi 300 KB al massimo.
            if (text.length > 300_000) text.takeLast(300_000) else text
        } catch (e: Exception) { "logcat non disponibile: ${e.message}" }
    }
}
