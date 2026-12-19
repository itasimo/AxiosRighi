package com.axios.righi.push

import java.io.ByteArrayOutputStream
import java.io.InputStream

/** Scrittore/lettore protobuf minimale (solo cio' che serve a checkin e MCS). */
class PbWriter {
    private val out = ByteArrayOutputStream()

    private fun varint(v: Long) {
        var x = v
        while (x and 0x7fL.inv() != 0L) {
            out.write(((x and 0x7f) or 0x80).toInt())
            x = x ushr 7
        }
        out.write(x.toInt())
    }

    private fun tag(field: Int, wire: Int) = varint(((field shl 3) or wire).toLong())

    fun int(field: Int, v: Long) { tag(field, 0); varint(v) }
    fun bool(field: Int, v: Boolean) = int(field, if (v) 1 else 0)
    fun fixed64(field: Int, v: Long) {
        tag(field, 1)
        for (i in 0 until 8) out.write(((v ushr (8 * i)) and 0xff).toInt())
    }
    fun bytes(field: Int, b: ByteArray) { tag(field, 2); varint(b.size.toLong()); out.write(b) }
    fun string(field: Int, s: String) = bytes(field, s.toByteArray(Charsets.UTF_8))
    fun message(field: Int, m: PbWriter) = bytes(field, m.toByteArray())
    fun toByteArray(): ByteArray = out.toByteArray()
}

class PbField(val number: Int, val wire: Int, val long: Long, val bytes: ByteArray?) {
    val string: String get() = String(bytes ?: ByteArray(0), Charsets.UTF_8)
}

object PbReader {
    fun parse(data: ByteArray): List<PbField> {
        val res = ArrayList<PbField>()
        var p = 0
        fun varint(): Long {
            var r = 0L; var shift = 0
            while (true) {
                val b = data[p++].toInt()
                r = r or ((b and 0x7f).toLong() shl shift)
                if (b and 0x80 == 0) return r
                shift += 7
            }
        }
        while (p < data.size) {
            val t = varint().toInt()
            val field = t ushr 3
            when (val wire = t and 7) {
                0 -> res.add(PbField(field, wire, varint(), null))
                1 -> {
                    var v = 0L
                    for (i in 0 until 8) v = v or ((data[p + i].toLong() and 0xff) shl (8 * i))
                    p += 8
                    res.add(PbField(field, wire, v, null))
                }
                2 -> {
                    val n = varint().toInt()
                    res.add(PbField(field, wire, 0, data.copyOfRange(p, p + n)))
                    p += n
                }
                5 -> {
                    var v = 0L
                    for (i in 0 until 4) v = v or ((data[p + i].toLong() and 0xff) shl (8 * i))
                    p += 4
                    res.add(PbField(field, wire, v, null))
                }
                else -> throw IllegalStateException("wire type $wire non supportato")
            }
        }
        return res
    }

    /** Legge un varint da uno stream; -1 a fine stream. */
    fun readVarint(s: InputStream): Int {
        var r = 0; var shift = 0
        while (true) {
            val b = s.read()
            if (b < 0) return -1
            r = r or ((b and 0x7f) shl shift)
            if (b and 0x80 == 0) return r
            shift += 7
            if (shift > 28) throw IllegalStateException("varint troppo lungo")
        }
    }
}
