package com.axios.righi.push

import android.content.Context
import android.os.Build
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.SecureRandom

/**
 * Registrazione FCM senza Play Services (stessi passi del client Firebase):
 *   1. checkin  -> androidId + securityToken
 *   2. Firebase Installations -> FID + auth token
 *   3. c2dm/register3 -> token FCM del progetto Axios
 * Il package e il cert SHA-1 inviati sono quelli dell'app Axios
 * (config.ts): Google li confronta come stringhe.
 */
object McsRegistration {
    private const val CHECKIN_URL = "https://android.clients.google.com/checkin"
    private const val REGISTER_URL = "https://android.clients.google.com/c2dm/register3"
    private const val GCM_VER = "243431037"
    private const val APP_VER = "1"

    class Credentials(val androidId: Long, val securityToken: Long)

    private fun prefs(ctx: Context) = PushPrefs.get(ctx)

    fun credentials(ctx: Context): Credentials? {
        val p = prefs(ctx)
        val id = p.getLong("mcs_android_id", 0)
        val tok = p.getLong("mcs_security_token", 0)
        return if (id != 0L && tok != 0L) Credentials(id, tok) else null
    }

    fun savedToken(ctx: Context): String? = prefs(ctx).getString("mcs_token", null)

    /** Registra il device se serve e restituisce il token. Thread-safe. */
    @Synchronized
    fun ensure(ctx: Context, cfg: PushConfig): String {
        val p = prefs(ctx)
        val saved = p.getString("mcs_token", null)
        // Il token resta valido finche' non cambia il sender (o si cancella).
        if (saved != null && p.getString("mcs_sender", "") == cfg.senderId && credentials(ctx) != null) {
            return saved
        }
        val cred = credentials(ctx) ?: checkin(ctx)
        val (fid, authToken) = installation(ctx, cfg)
        val token = try {
            register(cred, cfg, fid, authToken, extra = emptyMap())
        } catch (e: IllegalStateException) {
            // Subito dopo un checkin nuovo l'id non e' ancora attivo: si riprova.
            if (e.message?.contains("PHONE_REGISTRATION_ERROR") != true) throw e
            Thread.sleep(3000)
            register(cred, cfg, fid, authToken, extra = emptyMap())
        }
        p.edit().putString("mcs_token", token).putString("mcs_sender", cfg.senderId).apply()
        PushDispatcher.emitToken(token)
        return token
    }

    @Synchronized
    fun delete(ctx: Context, cfg: PushConfig) {
        val cred = credentials(ctx)
        val token = savedToken(ctx)
        if (cred != null && token != null) {
            try {
                val (fid, auth) = installation(ctx, cfg)
                register(cred, cfg, fid, auth, extra = mapOf("delete" to "true", "X-delete" to "true",
                    "X-subscription" to token, "sender" to token))
            } catch (_: Exception) { /* il token scade comunque */ }
        }
        prefs(ctx).edit().remove("mcs_token").remove("mcs_sender").remove("mcs_fid").apply()
    }

    /** Credenziali non piu' accettate da Google: al prossimo giro si rifanno. */
    @Synchronized
    fun forget(ctx: Context) {
        prefs(ctx).edit().remove("mcs_android_id").remove("mcs_security_token")
            .remove("mcs_token").remove("mcs_sender").remove("mcs_fid").apply()
    }

    fun topic(ctx: Context, cfg: PushConfig, topic: String, subscribe: Boolean) {
        val cred = credentials(ctx) ?: throw IllegalStateException("Device non registrato")
        val token = savedToken(ctx) ?: throw IllegalStateException("Token assente")
        val (fid, auth) = installation(ctx, cfg)
        val path = "/topics/$topic"
        val extra = mutableMapOf(
            "sender" to token, "X-subscription" to token,
            "gcm.topic" to path, "X-gcm.topic" to path,
            "X-scope" to path, "X-kid" to "|ID|1|",
        )
        if (!subscribe) { extra["delete"] = "true"; extra["X-delete"] = "true" }
        register(cred, cfg, fid, auth, extra)
    }

    // ---------------------------------------------------------- checkin

    private fun checkin(ctx: Context): Credentials {
        val chrome = PbWriter().apply { int(1, 2); string(2, "63.0.3234.0"); int(3, 1) }
        val checkin = PbWriter().apply { int(12, 3); message(13, chrome) }
        val req = PbWriter().apply {
            int(2, 0)
            message(4, checkin)
            int(14, 3)
            fixed64(13, 0)
            int(22, 0)
        }
        val conn = URL(CHECKIN_URL).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 20000; conn.readTimeout = 20000
        conn.setRequestProperty("Content-Type", "application/x-protobuf")
        conn.outputStream.use { it.write(req.toByteArray()) }
        android.util.Log.i("AxiosPush", "checkin HTTP ${conn.responseCode}")
        if (conn.responseCode != 200) throw IllegalStateException("checkin HTTP ${conn.responseCode}")
        val fields = PbReader.parse(conn.inputStream.use { it.readBytes() })
        val id = fields.firstOrNull { it.number == 7 && it.wire == 1 }?.long
            ?: throw IllegalStateException("checkin senza android_id")
        val sec = fields.firstOrNull { it.number == 8 && it.wire == 1 }?.long
            ?: throw IllegalStateException("checkin senza security_token")
        prefs(ctx).edit().putLong("mcs_android_id", id).putLong("mcs_security_token", sec).apply()
        return Credentials(id, sec)
    }

    // ---------------------------------------------------- installations

    private fun newFid(): String {
        val b = ByteArray(17)
        SecureRandom().nextBytes(b)
        b[0] = ((b[0].toInt() and 0x0f) or 0x70).toByte()
        return Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP).substring(0, 22)
    }

    private fun installation(ctx: Context, cfg: PushConfig): Pair<String, String> {
        val p = prefs(ctx)
        val fid = p.getString("mcs_fid", null) ?: newFid()
        val url = "https://firebaseinstallations.googleapis.com/v1/projects/${cfg.projectId}/installations"
        val body = JSONObject()
            .put("fid", fid).put("appId", cfg.appId)
            .put("authVersion", "FIS_v2").put("sdkVersion", "a:18.0.0")
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 20000; conn.readTimeout = 20000
        conn.setRequestProperty("Content-Type", "application/json")
        conn.setRequestProperty("Accept", "application/json")
        conn.setRequestProperty("x-goog-api-key", cfg.apiKey)
        conn.setRequestProperty("X-Android-Package", cfg.packageName)
        conn.setRequestProperty("X-Android-Cert", cfg.certSha1.uppercase())
        conn.setRequestProperty("x-firebase-client", "fire-installations/18.0.0")
        conn.outputStream.use { it.write(body.toString().toByteArray()) }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.use { String(it.readBytes()) } ?: ""
        android.util.Log.i("AxiosPush", "Firebase Installations HTTP $code")
        if (code !in 200..299) {
            android.util.Log.w("AxiosPush", "Installations: ${text.take(300)}")
            throw IllegalStateException("Firebase Installations HTTP $code: ${text.take(300)}")
        }
        val o = JSONObject(text)
        val realFid = o.optString("fid", fid)
        val auth = o.getJSONObject("authToken").getString("token")
        p.edit().putString("mcs_fid", realFid).apply()
        return realFid to auth
    }

    // ---------------------------------------------------------- register

    private fun register(
        cred: Credentials, cfg: PushConfig, fid: String, authToken: String,
        extra: Map<String, String>,
    ): String {
        val cert = cfg.certSha1.lowercase()
        val params = linkedMapOf(
            "app" to cfg.packageName,
            "X-subtype" to cfg.senderId,
            "sender" to cfg.senderId,
            "device" to cred.androidId.toULong().toString(),
            "cert" to cert,
            "app_ver" to APP_VER,
            "app_ver_name" to APP_VER,
            "osv" to Build.VERSION.SDK_INT.toString(),
            "gcm_ver" to GCM_VER,
            "plat" to "0",
            "target_ver" to "34",
            "X-scope" to "*",
            "X-appid" to fid,
            "X-gmp_app_id" to cfg.appId,
            "X-Goog-Firebase-Installations-Auth" to authToken,
            "X-cliv" to "fiid-21.1.0",
            "X-Firebase-Client" to "fire-installations/18.0.0",
            "X-firebase-app-name-hash" to "R1dAH9Ui7M-ynoznwBdw01tLxhI",
            "X-Android-Package" to cfg.packageName,
            "X-Android-Cert" to cert,
        )
        params.putAll(extra)
        val body = params.entries.joinToString("&") {
            URLEncoder.encode(it.key, "UTF-8") + "=" + URLEncoder.encode(it.value, "UTF-8")
        }
        val conn = URL(REGISTER_URL).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 20000; conn.readTimeout = 20000
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        conn.setRequestProperty(
            "Authorization",
            "AidLogin ${cred.androidId.toULong()}:${cred.securityToken.toULong()}",
        )
        conn.setRequestProperty("app", cfg.packageName)
        conn.setRequestProperty("gcm_ver", GCM_VER)
        conn.setRequestProperty("cert", cert)
        conn.setRequestProperty("app_ver", APP_VER)
        conn.outputStream.use { it.write(body.toByteArray()) }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.use { String(it.readBytes()) } ?: ""
        val token = Regex("(?:^|&)token=([^&\\s]+)").find(text)?.groupValues?.get(1)
        // Mai il token nei log: solo esito ed eventuale messaggio d'errore.
        android.util.Log.i("AxiosPush", "register3 HTTP $code " + if (token != null) "token ok" else text.take(200))
        if (code !in 200..299 || token == null) {
            // Errori tipici: PERMISSION_DENIED (API key ristretta), INVALID_SENDER, App Check.
            throw IllegalStateException("register3 HTTP $code: ${text.take(300)}")
        }
        return token
    }
}
