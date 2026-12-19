package com.axios.righi.push

import android.content.Context

/** Build C: connessione MCS diretta, senza Play Services. */
object PushTransportFactory {
    const val SOURCE = "mcs"
    fun create(ctx: Context): PushTransport = McsTransport(ctx.applicationContext)

    fun ensureInitialized(ctx: Context) {}
}

class McsTransport(private val ctx: Context) : PushTransport {
    override val source = "mcs"

    private fun cfg() = PushConfig.load(ctx) ?: throw IllegalStateException("Push non inizializzato")

    override fun init(config: PushConfig) {
        PushPrefs.get(ctx).edit().putBoolean("mcs_enabled", true).apply()
        PushDispatcher.ensureChannel(
            ctx, config.channelId, "Notifiche registro",
            android.app.NotificationManager.IMPORTANCE_HIGH,
        )
        McsService.start(ctx)
    }

    override fun getToken(): String = McsRegistration.ensure(ctx, cfg())

    override fun deleteToken() = McsRegistration.delete(ctx, cfg())

    override fun subscribeTopic(topic: String) = McsRegistration.topic(ctx, cfg(), topic, true)

    override fun unsubscribeTopic(topic: String) = McsRegistration.topic(ctx, cfg(), topic, false)

    override fun stop() {
        PushPrefs.get(ctx).edit().putBoolean("mcs_enabled", false).apply()
        McsService.stop(ctx)
    }
}
