package com.rediacc.testprovider

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialUnknownException
import androidx.credentials.exceptions.GetCredentialUnknownException
import androidx.credentials.provider.CallingAppInfo
import androidx.credentials.provider.PendingIntentHandler

/**
 * Runs the ceremony the picked entry stands for and hands the result back to Credential Manager, with no UI of its
 * own: the system sheet the person confirmed is the only consent screen a test authenticator needs.
 */
class ProviderActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val authenticator = Authenticator(PrefsCredentialStore(this))
        val result = Intent()
        try {
            when (intent.action) {
                ACTION_CREATE -> {
                    val req = PendingIntentHandler.retrieveProviderCreateCredentialRequest(intent)
                        ?: throw AuthenticatorException("no create request")
                    val call = req.callingRequest as? CreatePublicKeyCredentialRequest
                        ?: throw AuthenticatorException("not a passkey request")
                    val json = authenticator.register(call.requestJson, origin(req.callingAppInfo))
                    PendingIntentHandler.setCreateCredentialResponse(result, CreatePublicKeyCredentialResponse(json))
                }
                ACTION_GET -> {
                    val req = PendingIntentHandler.retrieveProviderGetCredentialRequest(intent)
                        ?: throw AuthenticatorException("no get request")
                    val option = req.credentialOptions.filterIsInstance<GetPublicKeyCredentialOption>().firstOrNull()
                        ?: throw AuthenticatorException("not a passkey request")
                    val id = intent.getStringExtra(EXTRA_CREDENTIAL_ID) ?: throw AuthenticatorException("no credential id")
                    val json = authenticator.assert(option.requestJson, id, origin(req.callingAppInfo))
                    PendingIntentHandler.setGetCredentialResponse(result, GetCredentialResponse(PublicKeyCredential(json)))
                }
                else -> throw AuthenticatorException("unknown action ${intent.action}")
            }
            Log.i(TAG, "${intent.action} answered")
        } catch (e: Exception) {
            Log.e(TAG, "${intent.action} failed: ${e.message}", e)
            if (intent.action == ACTION_CREATE) {
                PendingIntentHandler.setCreateCredentialException(result, CreateCredentialUnknownException(e.message))
            } else {
                PendingIntentHandler.setGetCredentialException(result, GetCredentialUnknownException(e.message))
            }
        }
        setResult(RESULT_OK, result)
        finish()
    }

    /** The caller is the Rediacc app (never a browser here), so its origin is the apk-key-hash facet. */
    private fun origin(info: CallingAppInfo): String {
        val signers = info.signingInfo.apkContentsSigners
        if (signers.isEmpty()) throw AuthenticatorException("the calling app has no signing certificate")
        return Authenticator.appOrigin(signers[0].toByteArray())
    }

    companion object {
        const val TAG = "RediaccTestProvider"
        const val ACTION_CREATE = "com.rediacc.testprovider.CREATE"
        const val ACTION_GET = "com.rediacc.testprovider.GET"
        const val EXTRA_CREDENTIAL_ID = "credentialId"
    }
}
