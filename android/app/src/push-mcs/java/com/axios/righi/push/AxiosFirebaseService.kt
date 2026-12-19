package com.axios.righi.push

import android.app.Service
import android.content.Intent
import android.os.IBinder

/** Segnaposto: nella build MCS non c'e' Firebase (il servizio e' disabilitato). */
class AxiosFirebaseService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
}
