package com.axios.righi.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Riceve i push anche con l'app chiusa (processo avviato da Play Services). */
class AxiosFirebaseService : FirebaseMessagingService() {
    override fun onCreate() {
        super.onCreate()
        PushTransportFactory.ensureInitialized(applicationContext)
    }

    override fun onNewToken(token: String) {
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
