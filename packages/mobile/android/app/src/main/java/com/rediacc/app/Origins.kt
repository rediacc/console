package com.rediacc.app

import java.net.URI
import java.net.URLDecoder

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

    /**
     * The portal URL an alert opens (a notification tap hands the app `<server>/account/approve/<id>`), when it is on
     * the selected [origin] and under `/account/`; else null, so a link to any other site never loads in the shell.
     */
    fun deepLink(url: String?, origin: String?): String? {
        if (url == null || origin == null || !sameOrigin(url, origin)) return null
        val uri = try {
            URI(url.trim())
        } catch (_: Exception) {
            return null
        }
        val path = uri.rawPath ?: return null
        // A percent-encoded dot segment (%2e%2e) decodes to `..`, so the decoded path is judged as well.
        val decoded = uri.path ?: return null
        if (!path.startsWith("/account/") || !decoded.startsWith("/account/")) return null
        if ((path.split('/') + decoded.split('/')).any { it == ".." }) return null
        return url.trim()
    }

    /**
     * The portal page of an app link `rediacc://open?url=<https page>`, else null. The page is judged as [deepLink]
     * judges one, against its own server; the JavaScript twin is src/shell.ts linkedPage.
     */
    fun appLink(link: String?): String? {
        if (link == null) return null
        val uri = try {
            URI(link.trim())
        } catch (_: Exception) {
            return null
        }
        if (!"rediacc".equals(uri.scheme, ignoreCase = true) || uri.host != "open") return null
        val raw = uri.rawQuery?.split('&')?.firstOrNull { it.startsWith("url=") } ?: return null
        val page = try {
            URLDecoder.decode(raw.removePrefix("url="), "UTF-8")
        } catch (_: IllegalArgumentException) {
            return null
        }
        return deepLink(page, normalize(page))
    }

    /** True when [url] is on [origin] exactly (scheme, host and port). */
    fun sameOrigin(url: String?, origin: String?): Boolean {
        if (url == null || origin == null) return false
        return normalize(url) == origin
    }
}
