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
        val body = data["gcm.notification.body"] ?: data["body"] ?: data["message"] ?: ""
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
            if (seen.put(n.getString("id"), true) != null) return
        }
        val rc = ctxRef?.get()
        if (rc != null && rc.hasActiveReactInstance()) emit(rc, "AxiosPushNotification", n)
        if (!foreground) show(ctx, n)
    }

    private fun show(ctx: Context, n: JSONObject) {
        val title = n.optString("title")
        val body = n.optString("body")
        // Il push e' solo un trigger: senza testo non c'e' nulla da mostrare.
        if (title.isEmpty() && body.isEmpty()) return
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
            .setSmallIcon(ctx.applicationInfo.icon)
            .setContentTitle(if (title.isEmpty()) "Registro" else title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        try {
            NotificationManagerCompat.from(ctx).notify(n.getString("id").hashCode(), notif)
        } catch (_: SecurityException) { /* POST_NOTIFICATIONS negato */ }
    }

    fun ensureChannel(ctx: Context, id: String, name: String, importance: Int) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(id) == null) {
            nm.createNotificationChannel(NotificationChannel(id, name, importance))
        }
    }

    /** Notifica toccata dall'utente (extra dell'intent di avvio). */
    fun handleOpenIntent(intent: Intent?) {
        val json = intent?.getStringExtra("axios_push") ?: return
        intent.removeExtra("axios_push")
        val n = try { JSONObject(json) } catch (_: Exception) { return }
        n.put("openedAt", System.currentTimeMillis())
        val rc = ctxRef?.get()
        if (rc != null && rc.hasActiveReactInstance()) emit(rc, "AxiosPushNotificationOpened", n)
        else pendingOpened = n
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
