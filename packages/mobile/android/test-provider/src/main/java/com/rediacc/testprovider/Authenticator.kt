package com.rediacc.testprovider

import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** One stored passkey. Keys and secrets are base64url; the private key is PKCS#8 DER. */
data class StoredCredential(
    val id: String,
    val rpId: String,
    val userHandle: String,
    val userName: String,
    val privateKey: String,
    val prfSecret: String,
    val counter: Long,
)

/** Where passkeys live; the app keeps them in its private SharedPreferences, the JVM tests in a map. */
interface CredentialStore {
    fun put(cred: StoredCredential)
    fun get(id: String): StoredCredential?
    fun forRp(rpId: String): List<StoredCredential>
}

class MemoryCredentialStore : CredentialStore {
    private val items = LinkedHashMap<String, StoredCredential>()
    override fun put(cred: StoredCredential) {
        items[cred.id] = cred
    }

    override fun get(id: String): StoredCredential? = items[id]
    override fun forRp(rpId: String): List<StoredCredential> = items.values.filter { it.rpId == rpId }
}

class AuthenticatorException(message: String) : Exception(message)

/**
 * A software WebAuthn authenticator answering the JSON Credential Manager hands a provider: the
 * PublicKeyCredentialCreationOptions / RequestOptions JSON in, the RegistrationResponseJSON /
 * AuthenticationResponseJSON out. Pure JVM code, so the unit tests drive it without a device.
 *
 * - Keys are P-256 (COSE alg -7), generated in software and stored by the [CredentialStore].
 * - Registration answers with "none" attestation; the attested credential data carries an all-zero AAGUID.
 * - Assertions sign `authenticatorData || SHA-256(clientDataJSON)` with SHA256withECDSA (DER) and bump a counter.
 * - PRF follows the WebAuthn PRF extension over CTAP2 hmac-secret: each credential has a random 32-byte secret and
 *   an evaluation returns HMAC-SHA-256(secret, SHA-256("WebAuthn PRF" || 0x00 || salt)).
 * - The clientDataJSON origin is the caller's: for an app it is `android:apk-key-hash:<base64url SHA-256 of its
 *   signing certificate>` ([appOrigin]), which is what the account server matches against
 *   MOBILE_ANDROID_CERT_SHA256.
 */
class Authenticator(private val store: CredentialStore, private val random: SecureRandom = SecureRandom()) {

    fun register(requestJson: String, origin: String): String {
        val req = JSONObject(requestJson)
        val rp = req.optJSONObject("rp") ?: throw AuthenticatorException("rp is required")
        val rpId = rp.optString("id").ifEmpty { throw AuthenticatorException("rp.id is required") }
        val user = req.optJSONObject("user") ?: throw AuthenticatorException("user is required")
        val challenge = req.optString("challenge").ifEmpty { throw AuthenticatorException("challenge is required") }
        if (!supportsEs256(req.optJSONArray("pubKeyCredParams"))) {
            throw AuthenticatorException("the relying party does not accept ES256 (-7)")
        }
        val excluded = idsOf(req.optJSONArray("excludeCredentials"))
        if (excluded.any { store.get(it) != null }) throw AuthenticatorException("a passkey for this account exists")

        val gen = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), random) }
        val pair = gen.generateKeyPair()
        val pub = pair.public as ECPublicKey
        val credId = ByteArray(32).also(random::nextBytes)
        val prfSecret = ByteArray(32).also(random::nextBytes)
        val cred = StoredCredential(
            id = b64(credId),
            rpId = rpId,
            userHandle = user.optString("id"),
            userName = user.optString("name").ifEmpty { user.optString("displayName") },
            privateKey = b64(pair.private.encoded),
            prfSecret = b64(prfSecret),
            counter = 0,
        )
        store.put(cred)

        val clientData = clientDataJson("webauthn.create", challenge, origin)
        val attested = AAGUID + ByteBuffer.allocate(2).putShort(credId.size.toShort()).array() + credId + coseKey(pub)
        val authData = authData(rpId, FLAG_UP or FLAG_UV or FLAG_AT, 0, attested)
        val attestation = Cbor.encode(linkedMapOf("fmt" to "none", "attStmt" to linkedMapOf<String, Any>(), "authData" to authData))

        val ext = JSONObject()
        val prfIn = req.optJSONObject("extensions")?.optJSONObject("prf")
        if (prfIn != null) {
            val prfOut = JSONObject().put("enabled", true)
            prfIn.optJSONObject("eval")?.let { prfOut.put("results", prfResults(prfSecret, it)) }
            ext.put("prf", prfOut)
        }
        if (req.optJSONObject("extensions")?.optBoolean("credProps") == true) {
            ext.put("credProps", JSONObject().put("rk", true))
        }
        val response = JSONObject()
            .put("clientDataJSON", b64(clientData))
            .put("attestationObject", b64(attestation))
            .put("authenticatorData", b64(authData))
            .put("transports", JSONArray().put("internal").put("hybrid"))
            .put("publicKeyAlgorithm", -7)
            .put("publicKey", b64(pub.encoded))
        return JSONObject()
            .put("id", cred.id)
            .put("rawId", cred.id)
            .put("type", "public-key")
            .put("authenticatorAttachment", "platform")
            .put("response", response)
            .put("clientExtensionResults", ext)
            .toString()
    }

    /** The stored passkeys a get request may use: same RP ID, and in its allow list when it has one. */
    fun candidates(requestJson: String): List<StoredCredential> {
        val req = JSONObject(requestJson)
        val rpId = req.optString("rpId")
        val allowed = idsOf(req.optJSONArray("allowCredentials"))
        return store.forRp(rpId).filter { allowed.isEmpty() || it.id in allowed }
    }

    fun assert(requestJson: String, credentialId: String, origin: String): String {
        val req = JSONObject(requestJson)
        val rpId = req.optString("rpId")
        val cred = store.get(credentialId) ?: throw AuthenticatorException("unknown credential")
        if (cred.rpId != rpId) throw AuthenticatorException("the credential belongs to ${cred.rpId}, not $rpId")
        val challenge = req.optString("challenge").ifEmpty { throw AuthenticatorException("challenge is required") }
        val counter = cred.counter + 1
        store.put(cred.copy(counter = counter))

        val clientData = clientDataJson("webauthn.get", challenge, origin)
        val authData = authData(rpId, FLAG_UP or FLAG_UV, counter, null)
        val key = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(unb64(cred.privateKey)))
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(key)
            update(authData)
            update(sha256(clientData))
            sign()
        }

        val ext = JSONObject()
        val prfIn = req.optJSONObject("extensions")?.optJSONObject("prf")
        if (prfIn != null) {
            val eval = prfIn.optJSONObject("evalByCredential")?.optJSONObject(cred.id) ?: prfIn.optJSONObject("eval")
            ext.put("prf", if (eval != null) JSONObject().put("results", prfResults(unb64(cred.prfSecret), eval)) else JSONObject())
        }
        val response = JSONObject()
            .put("clientDataJSON", b64(clientData))
            .put("authenticatorData", b64(authData))
            .put("signature", b64(signature))
            .put("userHandle", cred.userHandle)
        return JSONObject()
            .put("id", cred.id)
            .put("rawId", cred.id)
            .put("type", "public-key")
            .put("authenticatorAttachment", "platform")
            .put("response", response)
            .put("clientExtensionResults", ext)
            .toString()
    }

    private fun prfResults(secret: ByteArray, eval: JSONObject): JSONObject {
        val out = JSONObject()
        for (k in listOf("first", "second")) {
            val salt = eval.optString(k)
            if (salt.isNotEmpty()) out.put(k, b64(prf(secret, unb64(salt))))
        }
        if (!out.has("first")) throw AuthenticatorException("prf eval needs first")
        return out
    }

    companion object {
        const val FLAG_UP = 0x01
        const val FLAG_UV = 0x04
        const val FLAG_AT = 0x40
        private val AAGUID = ByteArray(16)
        private val PRF_LABEL = "WebAuthn PRF".toByteArray(Charsets.US_ASCII) + byteArrayOf(0)

        fun b64(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        fun unb64(s: String): ByteArray = Base64.getUrlDecoder().decode(s.trimEnd('='))
        fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

        /** WebAuthn PRF over hmac-secret: HMAC-SHA-256(secret, SHA-256("WebAuthn PRF" || 0x00 || salt)). */
        fun prf(secret: ByteArray, salt: ByteArray): ByteArray {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(secret, "HmacSHA256"))
            return mac.doFinal(sha256(PRF_LABEL + salt))
        }

        /** The facet origin Android gives an app caller: base64url (no padding) of SHA-256 over its signing cert. */
        fun appOrigin(signingCertDer: ByteArray): String = "android:apk-key-hash:" + b64(sha256(signingCertDer))

        fun clientDataJson(type: String, challenge: String, origin: String): ByteArray =
            JSONObject()
                .put("type", type)
                .put("challenge", challenge)
                .put("origin", origin)
                .put("crossOrigin", false)
                .toString()
                .toByteArray(Charsets.UTF_8)

        fun authData(rpId: String, flags: Int, counter: Long, attested: ByteArray?): ByteArray {
            val head = sha256(rpId.toByteArray(Charsets.UTF_8)) + byteArrayOf(flags.toByte()) +
                ByteBuffer.allocate(4).putInt(counter.toInt()).array()
            return if (attested == null) head else head + attested
        }

        /** The COSE_Key of an EC2 P-256 public key: {1: 2, 3: -7, -1: 1, -2: x, -3: y}. */
        fun coseKey(pub: ECPublicKey): ByteArray =
            Cbor.encode(
                linkedMapOf<Any, Any>(
                    1 to 2,
                    3 to -7,
                    -1 to 1,
                    -2 to fixed32(pub.w.affineX.toByteArray()),
                    -3 to fixed32(pub.w.affineY.toByteArray()),
                )
            )

        private fun fixed32(b: ByteArray): ByteArray = when {
            b.size == 32 -> b
            b.size > 32 -> b.copyOfRange(b.size - 32, b.size)
            else -> ByteArray(32 - b.size) + b
        }

        private fun supportsEs256(params: JSONArray?): Boolean {
            if (params == null || params.length() == 0) return true
            for (i in 0 until params.length()) if (params.optJSONObject(i)?.optInt("alg") == -7) return true
            return false
        }

        private fun idsOf(list: JSONArray?): Set<String> {
            if (list == null) return emptySet()
            return (0 until list.length()).mapNotNull { list.optJSONObject(it)?.optString("id")?.ifEmpty { null } }.toSet()
        }
    }
}
