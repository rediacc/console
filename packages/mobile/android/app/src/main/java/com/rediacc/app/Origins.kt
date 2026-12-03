package com.rediacc.app

import java.net.URI

/**
 * Origin rules shared by the shell and the passkey plugin, kept free of Android types so the JVM unit tests run them.
 * The JavaScript twin is packages/mobile/src/servers.ts normalizeServerUrl; both accept only https origins with a
 * host and no credentials.
 */
object Origins {
    /** `https://host[:port]` for a valid https origin, else null. A path, query or fragment is dropped. */
    fun normalize(input: String?): String? {
        if (input.isNullOrBlank()) return null
        val uri = try {
            URI(input.trim())
        } catch (_: Exception) {
            return null
        }
        if (!"https".equals(uri.scheme, ignoreCase = true)) return null
        val host = uri.host ?: return null
        if (host.isEmpty() || uri.rawUserInfo != null) return null
        val port = if (uri.port == -1 || uri.port == 443) "" else ":${uri.port}"
        return "https://${host.lowercase()}$port"
    }

    /** The portal URL the WebView loads for a selected origin. */
    fun portalUrl(origin: String): String = "$origin/account/"

    /** True when [url] is on [origin] exactly (scheme, host and port). */
    fun sameOrigin(url: String?, origin: String?): Boolean {
        if (url == null || origin == null) return false
        return normalize(url) == origin
    }
}
