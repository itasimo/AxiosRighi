package com.axios.righi.push

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.Executors

/**
 * Modulo nativo "AxiosPush". Il trasporto (FCM o MCS) e' scelto a build
 * time con -PpushTransport=fcm|mcs (default mcs): vedi PushTransportFactory
 * nelle cartelle src/push-fcm e src/push-mcs.
 */
class AxiosPushModule(private val rc: ReactApplicationContext) :
    ReactContextBaseJavaModule(rc), LifecycleEventListener, ActivityEventListener {

    private val io = Executors.newSingleThreadExecutor()
    private val transport: PushTransport by lazy { PushTransportFactory.create(rc.applicationContext) }

    init {
        PushDispatcher.attach(rc)
        rc.addLifecycleEventListener(this)
        rc.addActivityEventListener(this)
    }

    override fun getName() = "AxiosPush"

    override fun getConstants(): Map<String, Any> = mapOf(
        "source" to PushTransportFactory.SOURCE,
        "verbose" to com.axios.righi.BuildConfig.VERBOSE_LOG,
    )

    private fun run(p: Promise, code: String, block: () -> Any?) {
        io.execute {
            try { p.resolve(block()) } catch (e: Throwable) {
                android.util.Log.w("AxiosPush", "$code: ${e.message}")
                p.reject(code, e.message ?: code, e)
            }
        }
    }

    @ReactMethod
    fun init(configJson: String, p: Promise) = run(p, "PUSH_INIT") {
        val cfg = PushConfig.parse(configJson)
        PushPrefs.get(rc).edit().putString("config", configJson).apply()
        requestNotificationPermission()
        transport.init(cfg)
        rc.runOnUiQueueThread {
            PushDispatcher.handleOpenIntent(rc.currentActivity?.intent)
            PushDispatcher.flushPending()
        }
        null
    }

    @ReactMethod fun getToken(p: Promise) = run(p, "PUSH_TOKEN") { transport.getToken() }
    @ReactMethod fun deleteToken(p: Promise) = run(p, "PUSH_DELETE") { transport.deleteToken(); null }
    @ReactMethod fun subscribeTopic(t: String, p: Promise) = run(p, "PUSH_TOPIC") { transport.subscribeTopic(t); null }
    @ReactMethod fun unsubscribeTopic(t: String, p: Promise) = run(p, "PUSH_TOPIC") { transport.unsubscribeTopic(t); null }
    @ReactMethod fun stop(p: Promise) = run(p, "PUSH_STOP") {
        transport.stop()
        PushDispatcher.setRecipient(rc, null, null)
        null
    }
    /** Studente collegato: le notifiche per altri studenti vengono scartate. */
    @ReactMethod fun setRecipient(customerId: String?, userId: String?, p: Promise) =
        run(p, "PUSH_RECIPIENT") { PushDispatcher.setRecipient(rc, customerId, userId); null }
    /** Notifiche da mostrare e testi (src/push/rules.ts), validi ad app chiusa. */
    @ReactMethod fun setRules(rulesJson: String, p: Promise) = run(p, "PUSH_RULES") {
        PushPrefs.get(rc).edit().putString("rules", rulesJson).apply()
        null
    }
    /** Build development: dove inviare i log nativi (anche ad app chiusa). */
    @ReactMethod fun setLogEndpoint(url: String?, key: String?, p: Promise) =
        run(p, "PUSH_LOG_ENDPOINT") { DevUpload.setEndpoint(rc, url, key); null }
    /** Build development: logcat del processo dall'ultima lettura. */
    @ReactMethod fun dumpLogcat(p: Promise) = run(p, "LOGCAT") { DevLogcat.dump() }
    /** Ultime notifiche ricevute (JSON), poi svuota il registro. */
    @ReactMethod fun drainLog(p: Promise) = run(p, "PUSH_LOG") { PushLog.drain(rc) }

    // Richiesti da NativeEventEmitter.
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) return
        if (ContextCompat.checkSelfPermission(rc, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED) return
        val act = rc.currentActivity ?: return
        act.runOnUiThread {
            ActivityCompat.requestPermissions(act, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7301)
        }
    }

    override fun onHostResume() { PushDispatcher.foreground = true }
    override fun onHostPause() { PushDispatcher.foreground = false }
    override fun onHostDestroy() {}
    override fun onActivityResult(a: Activity, r: Int, c: Int, d: Intent?) {}
    override fun onNewIntent(intent: Intent) { PushDispatcher.handleOpenIntent(intent) }
}

class AxiosPushPackage : ReactPackage {
    override fun createNativeModules(c: ReactApplicationContext): List<NativeModule> =
        listOf(AxiosPushModule(c))

    override fun createViewManagers(c: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
