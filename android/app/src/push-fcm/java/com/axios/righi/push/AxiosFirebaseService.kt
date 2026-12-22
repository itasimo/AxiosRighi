package com.axios.righi.push

import android.content.Intent
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

/** Riceve i push anche con l'app chiusa (processo avviato da Play Services). */
class AxiosFirebaseService : FirebaseMessagingService() {
    override fun onCreate() {
        super.onCreate()
        PushTransportFactory.ensureInitialized(applicationContext)
    }

    /**
     * Tutti i messaggi passano da qui. Se il payload ha una parte
     * "notification" e l'app non e' in primo piano, la libreria Firebase la
     * mostrerebbe da sola senza chiamare onMessageReceived: niente filtro per
     * studente, niente doppioni scartati e, al tocco, un intent con il
     * click_action del plugin Cordova di Axios che questa app non gestisce.
     * Quindi i messaggi li gestiamo sempre noi, come con MCS.
     */
    override fun handleIntent(intent: Intent) {
        val action = intent.action
        if (action == "com.google.android.c2dm.intent.RECEIVE" ||
            action == "com.google.firebase.messaging.RECEIVE_DIRECT_BOOT"
        ) {
            val extras = intent.extras ?: return
            // Build development: messaggio grezzo, con tutte le chiavi.
            PushLog.event(applicationContext, "fcm messaggio grezzo", JSONObject()
                .put("action", action)
                .put("extras", PushLog.bundleToJson(extras)))
            // deleted_messages / send_event / send_error: non sono notifiche.
            val type = extras.getString("message_type")
            if (type != null && type != "gcm") return
            onMessageReceived(RemoteMessage(extras))
            return
        }
        PushLog.event(applicationContext, "fcm intent", JSONObject()
            .put("action", action ?: "")
            .put("extras", PushLog.bundleToJson(intent.extras)))
        super.handleIntent(intent)
    }

    override fun onNewToken(token: String) {
        PushLog.event(applicationContext, "fcm nuovo token", token)
        PushDispatcher.emitToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        android.util.Log.i("AxiosPush", "FCM: messaggio ricevuto")
        val raw = HashMap<String, String>(message.data)
        message.notification?.let {
            it.title?.let { t -> raw["gcm.notification.title"] = t }
            it.body?.let { b -> raw["gcm.notification.body"] = b }
        }
        message.from?.let { f -> if (f.startsWith("/topics/")) raw.putIfAbsent("topic", f) }
        val n = PushDispatcher.normalize(raw, message.messageId, "fcm")
        PushDispatcher.deliver(applicationContext, n)
    }
}
