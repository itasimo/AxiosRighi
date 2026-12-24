package com.axios.righi.push

import com.axios.righi.BuildConfig

import android.content.Context
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import javax.net.ssl.SSLSocketFactory

/**
 * Connessione MCS (Mobile Connection Server): protobuf su TLS verso
 * mtalk.google.com:5228. Frame: [versione 41 solo al primo] tag, varint
 * lunghezza, payload.
 */
class McsClient(private val ctx: Context) {
    private companion object {
        const val HOST = "mtalk.google.com"
        const val PORT = 5228
        const val VERSION = 41
        const val TAG_PING = 0
        const val TAG_ACK = 1
        const val TAG_LOGIN_REQ = 2
        const val TAG_LOGIN_RESP = 3
        const val TAG_CLOSE = 4
        const val TAG_IQ = 7
        const val TAG_DATA = 8
        const val HEARTBEAT_MS = 4 * 60 * 1000L
        const val MAX_IDS = 100
    }

    @Volatile private var socket: Socket? = null
    @Volatile var running = false
    @Volatile var connected = false
    private var thread: Thread? = null
    // Attesa tra un tentativo e l'altro, interrotta quando torna la rete.
    private val waitLock = Object()
    private var wakeUp = false
    private var refusedLogins = 0

    private val prefs get() = PushPrefs.get(ctx)

    fun start() {
        if (running) return
        running = true
        thread = Thread({ loop() }, "mcs-client").also { it.isDaemon = true; it.start() }
    }

    fun stop() {
        running = false
        connected = false
        try { socket?.close() } catch (_: Exception) {}
        thread?.interrupt()
    }

    /** Chiude il socket: il loop si riconnette (cambio rete, risveglio). */
    fun reconnectNow() {
        try { socket?.close() } catch (_: Exception) {}
        synchronized(waitLock) { wakeUp = true; waitLock.notifyAll() }
    }

    private fun loop() {
        var backoff = 2000L
        while (running) {
            try {
                val cfg = PushConfig.load(ctx) ?: run { Thread.sleep(5000); null } ?: continue
                McsRegistration.ensure(ctx, cfg) // garantisce checkin + token
                session()
            } catch (e: InterruptedException) {
                if (!running) return
            } catch (e: Exception) {
                android.util.Log.w("AxiosPush", "MCS: ${e.message}")
                PushLog.event(ctx, "mcs errore connessione", e.toString())
                // rete assente, socket chiuso, errore di registrazione: si riprova
            }
            // Era collegato: la caduta e' nuova, si riparte da un'attesa breve.
            if (connected) backoff = 2000L
            connected = false
            if (!running) return
            val woken = try { pause(backoff) } catch (_: InterruptedException) { if (!running) return; false }
            backoff = if (woken) 2000L else minOf(backoff * 2, 5 * 60 * 1000L)
        }
    }

    /** Aspetta al massimo ms; true se interrotta da reconnectNow(). */
    private fun pause(ms: Long): Boolean {
        synchronized(waitLock) {
            // Anche al risveglio almeno un secondo, per non insistere a vuoto.
            val already = wakeUp
            wakeUp = false
            waitLock.wait(if (already) 1000L else ms)
            val woken = already || wakeUp
            wakeUp = false
            return woken
        }
    }

    private fun session() {
        val cred = McsRegistration.credentials(ctx) ?: throw IllegalStateException("no creds")
        val raw = Socket()
        raw.connect(InetSocketAddress(HOST, PORT), 20000)
        val s = (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, HOST, PORT, true)
        socket = s
        s.soTimeout = (HEARTBEAT_MS + 60_000).toInt()
        s.keepAlive = true
        val input = s.getInputStream()
        val output = s.getOutputStream()

        // --- login
        val idHex = java.lang.Long.toHexString(cred.androidId)
        val received = loadIds()
        val login = PbWriter().apply {
            string(1, "chrome-63.0.3234.0")
            string(2, "mcs.android.com")
            string(3, cred.androidId.toULong().toString())
            string(4, cred.androidId.toULong().toString())
            string(5, cred.securityToken.toULong().toString())
            string(6, "android-$idHex")
            message(8, PbWriter().apply { string(1, "new_vc"); string(2, "1") })
            for (id in received) string(10, id)
            bool(12, false)
            bool(14, true)
            int(16, 2)
            int(17, 1)
        }
        output.write(VERSION)
        send(output, TAG_LOGIN_REQ, login.toByteArray())

        val version = input.read()
        if (version < 0) throw IllegalStateException("EOF")
        var lastHeartbeat = System.currentTimeMillis()
        val pinger = Thread {
            try {
                while (running && socket === s) {
                    Thread.sleep(HEARTBEAT_MS)
                    if (System.currentTimeMillis() - lastHeartbeat >= HEARTBEAT_MS - 1000) {
                        synchronized(output) { send(output, TAG_PING, ByteArray(0)) }
                    }
                }
            } catch (_: Exception) {}
        }.also { it.isDaemon = true; it.start() }

        try {
            while (running) {
                val tag = input.read()
                if (tag < 0) throw IllegalStateException("EOF")
                val len = PbReader.readVarint(input)
                if (len < 0) throw IllegalStateException("EOF")
                val payload = readFully(input, len)
                lastHeartbeat = System.currentTimeMillis()
                when (tag) {
                    TAG_LOGIN_RESP -> {
                        val f = PbReader.parse(payload)
                        if (f.any { it.number == 7 && it.wire == 2 && it.bytes!!.isNotEmpty() }) {
                            // errore di login: credenziali non piu' valide
                            // Rifiutate piu' volte: nuova registrazione.
                            if (++refusedLogins >= 3) {
                                refusedLogins = 0
                                McsRegistration.forget(ctx)
                            }
                            throw IllegalStateException("login MCS rifiutato")
                        }
                        refusedLogins = 0
                        connected = true
                        android.util.Log.i("AxiosPush", "MCS: login ok")
                        PushLog.event(ctx, "mcs connesso", null)
                        // il server ha preso gli ack dei messaggi gia' ricevuti
                        prefs.edit().remove("mcs_ids").apply()
                    }
                    TAG_PING -> synchronized(output) { send(output, TAG_ACK, ByteArray(0)) }
                    TAG_ACK, TAG_IQ -> {}
                    TAG_CLOSE -> throw IllegalStateException("close dal server")
                    TAG_DATA -> onData(payload)
                }
            }
        } finally {
            pinger.interrupt()
            try { s.close() } catch (_: Exception) {}
        }
    }

    private fun send(out: OutputStream, tag: Int, payload: ByteArray) {
        val header = java.io.ByteArrayOutputStream()
        header.write(tag)
        var n = payload.size
        while (n and 0x7f.inv() != 0) { header.write((n and 0x7f) or 0x80); n = n ushr 7 }
        header.write(n)
        out.write(header.toByteArray())
        out.write(payload)
        out.flush()
    }

    private fun readFully(input: InputStream, len: Int): ByteArray {
        val buf = ByteArray(len)
        var off = 0
        while (off < len) {
            val r = input.read(buf, off, len - off)
            if (r < 0) throw IllegalStateException("EOF")
            off += r
        }
        return buf
    }

    private fun onData(payload: ByteArray) {
        val fields = PbReader.parse(payload)
        // Solo struttura (numeri di campo e dimensioni), mai i valori.
        android.util.Log.d("McsData", fields.joinToString(" ") {
            "${it.number}:w${it.wire}:${it.bytes?.size ?: it.long}".let { x -> if (it.wire == 0 || it.wire == 1) "${it.number}:w${it.wire}" else x }
        })
        if (BuildConfig.VERBOSE_LOG) {
            // Build development: messaggio grezzo completo (stringhe dei campi).
            val dump = org.json.JSONArray()
            for (f in fields) dump.put(org.json.JSONObject()
                .put("n", f.number).put("w", f.wire)
                .put("v", f.bytes?.let { String(it, Charsets.UTF_8) } ?: f.long.toString()))
            PushLog.event(ctx, "mcs messaggio grezzo", dump)
        }
        val raw = LinkedHashMap<String, String>()
        var messageId: String? = null
        var persistentId: String? = null
        var from: String? = null
        for (f in fields) {
            when (f.number) {
                2 -> messageId = f.string
                3 -> from = f.string
                7 -> {
                    var k = ""; var v = ""
                    for (a in PbReader.parse(f.bytes!!)) {
                        if (a.number == 1) k = a.string else if (a.number == 2) v = a.string
                    }
                    raw[k] = v
                }
                9 -> persistentId = f.string
            }
        }
        // Messaggio cifrato (raw_data, campo 21): Axios non lo usa.
        if (from != null && from.startsWith("/topics/")) raw.putIfAbsent("topic", from)
        persistentId?.let { saveId(it) }
        val n = PushDispatcher.normalize(raw, messageId ?: persistentId, "mcs")
        PushDispatcher.deliver(ctx, n)
    }

    // id persistenti ricevuti, da confermare al prossimo login
    private fun loadIds(): List<String> =
        prefs.getString("mcs_ids", "")!!.split(",").filter { it.isNotEmpty() }

    private fun saveId(id: String) {
        val ids = (loadIds() + id).takeLast(MAX_IDS)
        prefs.edit().putString("mcs_ids", ids.joinToString(",")).apply()
    }
}
