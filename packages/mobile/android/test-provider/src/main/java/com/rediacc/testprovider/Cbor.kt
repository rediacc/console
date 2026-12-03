package com.rediacc.testprovider

import java.io.ByteArrayOutputStream

/**
 * The small CBOR encoder (RFC 8949) the authenticator needs: unsigned and negative integers, byte and text strings,
 * arrays and maps, written in definite lengths. Map entries keep the order given, which callers keep canonical
 * (shorter keys first, as CTAP2 requires for the COSE key and the attestation object).
 */
object Cbor {
    fun encode(value: Any?): ByteArray = ByteArrayOutputStream().also { write(it, value) }.toByteArray()

    private fun head(out: ByteArrayOutputStream, major: Int, n: Long) {
        val m = major shl 5
        when {
            n < 24 -> out.write(m or n.toInt())
            n < 0x100 -> {
                out.write(m or 24)
                out.write(n.toInt())
            }
            n < 0x10000 -> {
                out.write(m or 25)
                out.write((n shr 8).toInt() and 0xff)
                out.write(n.toInt() and 0xff)
            }
            n < 0x100000000L -> {
                out.write(m or 26)
                for (shift in intArrayOf(24, 16, 8, 0)) out.write((n shr shift).toInt() and 0xff)
            }
            else -> {
                out.write(m or 27)
                for (shift in 56 downTo 0 step 8) out.write((n shr shift).toInt() and 0xff)
            }
        }
    }

    private fun write(out: ByteArrayOutputStream, value: Any?) {
        when (value) {
            is Int -> write(out, value.toLong())
            is Long -> if (value >= 0) head(out, 0, value) else head(out, 1, -1 - value)
            is ByteArray -> {
                head(out, 2, value.size.toLong())
                out.write(value)
            }
            is String -> {
                val bytes = value.toByteArray(Charsets.UTF_8)
                head(out, 3, bytes.size.toLong())
                out.write(bytes)
            }
            is List<*> -> {
                head(out, 4, value.size.toLong())
                value.forEach { write(out, it) }
            }
            is Map<*, *> -> {
                head(out, 5, value.size.toLong())
                for ((k, v) in value) {
                    write(out, k)
                    write(out, v)
                }
            }
            is Boolean -> out.write(if (value) 0xf5 else 0xf4)
            null -> out.write(0xf6)
            else -> throw IllegalArgumentException("no CBOR form for ${value::class.java.name}")
        }
    }
}
