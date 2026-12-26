package com.rediacc.app

/** RP ID scoping, pure for the JVM tests. */
object RpIds {
    /** A present-but-empty RP ID means the request left it to the host (WebAuthn default); a missing one (null) stays missing and is refused. */
    fun effective(rpId: String?, host: String): String? = rpId?.ifEmpty { host }

    /** WebAuthn's rule: the RP ID is the origin's host or a registrable parent of it (no bare public suffix check here). */
    fun allowed(rpId: String?, host: String): Boolean {
        if (rpId.isNullOrEmpty()) return false
        val rp = rpId.lowercase()
        val h = host.lowercase()
        if (!rp.contains('.')) return false
        return h == rp || h.endsWith(".$rp")
    }
}
