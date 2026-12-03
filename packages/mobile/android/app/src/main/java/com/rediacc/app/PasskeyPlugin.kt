package com.rediacc.app

import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Native passkeys with PRF for the portal running in the shell (PLAN-ai-security-fixes-mobile Design J5), through
 * Android Credential Manager. The portal reaches it only through private/account/web/src/lib/passkey-transport.ts,
 * which hands over the WebAuthn options as JSON (binary values base64url) and gets the response JSON back, PRF output
 * included in `clientExtensionResults.prf`.
 *
 * Credential Manager binds a native caller to an RP ID through the domain's /.well-known/assetlinks.json (served by
 * the account server from MOBILE_ANDROID_CERT_SHA256). On top of that, this plugin refuses an RP ID that is not the
 * selected server's host or a parent domain of it, so a page cannot ask for another site's passkeys even if it ever
 * reached the bridge.
 */
@CapacitorPlugin(name = "Passkey")
class PasskeyPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val manager by lazy { CredentialManager.create(context) }

    override fun handleOnDestroy() {
        scope.cancel()
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val out = JSObject()
        out.put("available", android.os.Build.VERSION.SDK_INT >= 28)
        out.put("platform", "android")
        out.put("callbackLogin", false)
        call.resolve(out)
    }

    @PluginMethod
    fun create(call: PluginCall) {
        val requestJson = checkedRequest(call, "rp") ?: return
        scope.launch {
            try {
                val res = manager.createCredential(activity, CreatePublicKeyCredentialRequest(requestJson))
                val json = (res as? CreatePublicKeyCredentialResponse)?.registrationResponseJson
                if (json == null) call.reject("unexpected credential type", "unknown") else call.resolve(JSObject().put("responseJson", json))
            } catch (e: CreateCredentialCancellationException) {
                call.reject(e.message ?: "cancelled", "cancelled")
            } catch (e: CreateCredentialException) {
                call.reject(e.message ?: e.type, e.type)
            }
        }
    }

    @PluginMethod
    fun get(call: PluginCall) {
        val requestJson = checkedRequest(call, null) ?: return
        scope.launch {
            try {
                val res = manager.getCredential(
                    activity,
                    GetCredentialRequest(listOf(GetPublicKeyCredentialOption(requestJson)))
                )
                val cred = res.credential
                if (cred is PublicKeyCredential) {
                    call.resolve(JSObject().put("responseJson", cred.authenticationResponseJson))
                } else {
                    call.reject("unexpected credential type", "unknown")
                }
            } catch (e: GetCredentialCancellationException) {
                call.reject(e.message ?: "cancelled", "cancelled")
            } catch (e: NoCredentialException) {
                call.reject(e.message ?: "no credential", "no-credential")
            } catch (e: GetCredentialException) {
                call.reject(e.message ?: e.type, e.type)
            }
        }
    }

    /** The request JSON when its RP ID belongs to the selected server; otherwise rejects the call and returns null. */
    private fun checkedRequest(call: PluginCall, rpObject: String?): String? {
        val raw = call.getString("requestJson")
        if (raw == null) {
            call.reject("requestJson is required", "bad-request")
            return null
        }
        val selected = ServerStore(context).selected
        val host = selected?.let { java.net.URI(it).host }
        val rpId = try {
            val obj = JSONObject(raw)
            if (rpObject != null) obj.optJSONObject(rpObject)?.optString("id") else obj.optString("rpId")
        } catch (_: Exception) {
            null
        }
        if (host == null || !RpIds.allowed(rpId?.ifEmpty { host }, host)) {
            call.reject("the passkey's site does not match the selected server", "rp-mismatch")
            return null
        }
        return raw
    }
}

/** RP ID scoping, pure for the JVM tests. */
object RpIds {
    /** WebAuthn's rule: the RP ID is the origin's host or a registrable parent of it (no bare public suffix check here). */
    fun allowed(rpId: String?, host: String): Boolean {
        if (rpId.isNullOrEmpty()) return false
        val rp = rpId.lowercase()
        val h = host.lowercase()
        if (!rp.contains('.')) return false
        return h == rp || h.endsWith(".$rp")
    }
}
