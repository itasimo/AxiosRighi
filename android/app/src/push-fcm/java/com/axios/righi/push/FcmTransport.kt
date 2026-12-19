package com.axios.righi.push

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import java.util.concurrent.TimeUnit

/** Build B: Play Services + Firebase Messaging, progetto axios-notification-center. */
object PushTransportFactory {
    const val SOURCE = "fcm"
    fun create(ctx: Context): PushTransport = FcmTransport(ctx.applicationContext)

    /** Chiamato da Application.onCreate: Firebase pronto anche a processo freddo. */
    fun ensureInitialized(ctx: Context) {
        PushConfig.load(ctx)?.let { ensureFirebase(ctx, it) }
    }
}

/** Inizializza (una volta) l'app Firebase con i parametri pubblici di Axios. */
internal fun ensureFirebase(ctx: Context, cfg: PushConfig): FirebaseApp {
    FirebaseApp.getApps(ctx).firstOrNull()?.let { return it }
    val options = FirebaseOptions.Builder()
        .setApplicationId(cfg.appId)
        .setApiKey(cfg.apiKey)
        .setProjectId(cfg.projectId)
        .setGcmSenderId(cfg.senderId)
        .build()
    return FirebaseApp.initializeApp(ctx, options)
}

class FcmTransport(private val ctx: Context) : PushTransport {
    override val source = "fcm"

    private fun messaging(): FirebaseMessaging {
        val cfg = PushConfig.load(ctx) ?: throw IllegalStateException("Push non inizializzato")
        ensureFirebase(ctx, cfg)
        return FirebaseMessaging.getInstance()
    }

    private fun <T> await(t: com.google.android.gms.tasks.Task<T>): T =
        Tasks.await(t, 30, TimeUnit.SECONDS)

    override fun init(config: PushConfig) {
        ensureFirebase(ctx, config)
        PushDispatcher.ensureChannel(
            ctx, config.channelId, "Notifiche registro",
            android.app.NotificationManager.IMPORTANCE_HIGH,
        )
        FirebaseMessaging.getInstance().isAutoInitEnabled = true
    }

    override fun getToken(): String = await(messaging().token)
    override fun deleteToken() { await(messaging().deleteToken()) }
    override fun subscribeTopic(topic: String) { await(messaging().subscribeToTopic(topic)) }
    override fun unsubscribeTopic(topic: String) { await(messaging().unsubscribeFromTopic(topic)) }
    override fun stop() { /* Play Services gestisce la consegna: nulla da fermare */ }
}
