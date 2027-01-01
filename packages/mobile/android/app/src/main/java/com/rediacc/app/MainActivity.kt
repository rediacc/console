package com.rediacc.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import com.getcapacitor.BridgeActivity
import com.getcapacitor.CapConfig

/**
 * The thin shell (PLAN-ai-security-fixes-mobile Design J4). With no server selected the bundled picker loads from the
 * app's own origin. With one selected, `server.url` is `<origin>/account/`: the WebView loads the portal directly, so
 * its cookies are first-party and the SPA always matches its server, and Capacitor's allowed origins (the plugin
 * bridge and the document-start injection) are exactly the app origin and that server. Nothing else is configured
 * as navigable, so any other origin opens in the system browser.
 */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ServerShellPlugin::class.java)
        registerPlugin(PasskeyPlugin::class.java)
        takeAppLink(intent)
        val selected = ServerStore(this).selected
        // A page of another server opens the picker, never that server by itself.
        val linked = Origins.appLink(ServerStore.link)
        config = shellConfig(if (linked == null || Origins.sameOrigin(linked, selected)) selected else null)
        super.onCreate(savedInstanceState)
        openDeepLink(intent)
        openLinkedPage(selected)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val webView = bridge?.webView
                if (webView != null && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (!takeAppLink(intent)) return openDeepLink(intent)
        // The bridge is built around one server, so a page of another one goes through the picker.
        val selected = ServerStore(this).selected
        if (Origins.sameOrigin(Origins.appLink(ServerStore.link), selected)) openLinkedPage(selected) else recreate()
    }

    /** Keep the link an intent carries; the intent is emptied, so a recreated activity does not take it again. */
    private fun takeAppLink(intent: Intent?): Boolean {
        val link = intent?.dataString
        if (Origins.appLink(link) == null) return false
        ServerStore.link = link
        intent?.data = null
        return true
    }

    /** Load the page an app link named, once its server is the selected one. */
    private fun openLinkedPage(selected: String?) {
        val url = Origins.deepLink(Origins.appLink(ServerStore.link), selected) ?: return
        ServerStore.link = null
        val webView = bridge?.webView ?: return
        webView.post { webView.loadUrl(url) }
    }

    /**
     * An alert's tap opens the app with the portal page as the intent data (an explicit intent, so no filter for https
     * pages is declared); it loads only when it is on the selected server ([Origins.deepLink]).
     */
    private fun openDeepLink(intent: Intent?) {
        val url = Origins.deepLink(intent?.dataString, ServerStore(this).selected) ?: return
        val webView = bridge?.webView ?: return
        webView.post { webView.loadUrl(url) }
    }

    private fun shellConfig(selected: String?): CapConfig {
        val builder = CapConfig.Builder(this)
            .setHostname("localhost")
            .setAndroidScheme("https")
            .setErrorPath("offline.html")
            .setAllowNavigation(arrayOf())
            .setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        if (selected != null) builder.setServerUrl(Origins.portalUrl(selected))
        return builder.create()
    }
}
