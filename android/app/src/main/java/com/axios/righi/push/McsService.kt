package com.axios.righi.push

import com.axios.righi.R

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/** Foreground service che tiene aperta la connessione MCS. */
class McsService : Service() {
    companion object {
        private const val CHANNEL = "axios_push_service"
        private const val NOTIF_ID = 7302
        @Volatile var client: McsClient? = null

        fun start(ctx: Context) {
            ContextCompat.startForegroundService(ctx, Intent(ctx, McsService::class.java))
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, McsService::class.java))
        }
    }

    private var netCb: ConnectivityManager.NetworkCallback? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        PushDispatcher.ensureChannel(
            this, CHANNEL, "Connessione notifiche", NotificationManager.IMPORTANCE_MIN,
        )
        val notif: Notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Notifiche attive")
            .setContentText("In ascolto del registro")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIF_ID, notif)
            }
        } catch (e: Exception) {
            // Riavviato dal sistema in background: da Android 12 puo' non
            // essere permesso. Si riparte alla prossima apertura dell'app.
            PushLog.event(this, "mcs servizio non avviato", e.toString())
            stopSelf()
            return START_NOT_STICKY
        }
        if (client == null) client = McsClient(applicationContext)
        client!!.start()
        registerNetworkCallback()
        return START_STICKY
    }

    private fun registerNetworkCallback() {
        if (netCb != null) return
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                // nuova rete: il vecchio socket e' morto, riconnetti subito
                if (client?.connected == false) client?.reconnectNow()
            }
        }
        netCb = cb
        try { cm.registerDefaultNetworkCallback(cb) } catch (_: Exception) {}
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // l'utente ha chiuso l'app dai recenti: il servizio resta vivo
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        netCb?.let { try { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) } catch (_: Exception) {} }
        netCb = null
        wakeLock?.let { if (it.isHeld) it.release() }
        client?.stop()
        client = null
        super.onDestroy()
    }
}

/** Riavvia il servizio dopo il riavvio del telefono o un aggiornamento. */
class McsBootReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (PushPrefs.get(ctx).getBoolean("mcs_enabled", false)) {
            try { McsService.start(ctx) } catch (_: Exception) {}
        }
    }
}
