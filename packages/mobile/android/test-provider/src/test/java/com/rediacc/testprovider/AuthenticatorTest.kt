package com.rediacc.testprovider

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

class AuthenticatorTest {
    private val origin = Authenticator.appOrigin(byteArrayOf(1, 2, 3))
    private val salt = Authenticator.b64("rediacc-salt".toByteArray())

    private fun creation(prf: String = """{"eval":{"first":"$salt"}}""") = """
        {"rp":{"id":"10.0.2.2.nip.io","name":"Rediacc"},"user":{"id":"dXNlcg","name":"e2e@rediacc.test","displayName":"E2E"},
         "challenge":"Y2hhbGxlbmdl","pubKeyCredParams":[{"type":"public-key","alg":-8},{"type":"public-key","alg":-7}],
         "attestation":"none","extensions":{"credProps":true,"prf":$prf}}
    """.trimIndent()

    private fun request(id: String?, prf: String = """{"eval":{"first":"$salt"}}""") = """
        {"rpId":"10.0.2.2.nip.io","challenge":"c2Vjb25k",
         "allowCredentials":${if (id == null) "[]" else """[{"type":"public-key","id":"$id"}]"""},
         "extensions":{"prf":$prf}}
    """.trimIndent()

    @Test
    fun cborEncodesTheShapesTheAuthenticatorWrites() {
        assertArrayEquals(byteArrayOf(0x00), Cbor.encode(0))
        assertArrayEquals(byteArrayOf(0x17), Cbor.encode(23))
        assertArrayEquals(byteArrayOf(0x18, 0x18), Cbor.encode(24))
        assertArrayEquals(byteArrayOf(0x19, 0x01, 0x00), Cbor.encode(256))
        assertArrayEquals(byteArrayOf(0x20), Cbor.encode(-1))
        assertArrayEquals(byteArrayOf(0x26), Cbor.encode(-7))
        assertArrayEquals(byteArrayOf(0x43, 1, 2, 3), Cbor.encode(byteArrayOf(1, 2, 3)))
        assertArrayEquals(byteArrayOf(0x63, 'f'.code.toByte(), 'm'.code.toByte(), 't'.code.toByte()), Cbor.encode("fmt"))
        assertArrayEquals(byteArrayOf(0xa1.toByte(), 0x01, 0x02), Cbor.encode(mapOf(1 to 2)))
        assertArrayEquals(byteArrayOf(0x82.toByte(), 0x01, 0x20), Cbor.encode(listOf(1, -1)))
        assertArrayEquals(byteArrayOf(0xa0.toByte()), Cbor.encode(emptyMap<String, Any>()))
    }

    @Test
    fun prfMatchesTheWebAuthnPrfOverHmacSecretVector() {
        // python3: hmac.new(bytes(range(32)), sha256(b"WebAuthn PRF\x00" + b"rediacc-salt").digest(), sha256)
        val secret = ByteArray(32) { it.toByte() }
        val out = Authenticator.prf(secret, "rediacc-salt".toByteArray())
        assertEquals("f4e604dc899af772afa8eb8743d89dd10932201c4fd34ad582e152203241f577", out.joinToString("") { "%02x".format(it) })
    }

    @Test
    fun theAppOriginIsTheBase64UrlCertHash() {
        // python3: urlsafe_b64encode(sha256(bytes([1,2,3])).digest()).rstrip(b"=")
        assertEquals("android:apk-key-hash:A5BYxvLAy0ksUzsKTRTvd8wPeKvMztUofYShogEc-4E", origin)
    }

    @Test
    fun registrationAnswersNoneAttestationWithTheCallerOriginAndPrfEnabled() {
        val store = MemoryCredentialStore()
        val res = JSONObject(Authenticator(store).register(creation(), origin))
        val id = res.getString("id")
        assertEquals(id, res.getString("rawId"))
        assertEquals("public-key", res.getString("type"))
        val response = res.getJSONObject("response")
        val clientData = JSONObject(String(Authenticator.unb64(response.getString("clientDataJSON"))))
        assertEquals("webauthn.create", clientData.getString("type"))
        assertEquals("Y2hhbGxlbmdl", clientData.getString("challenge"))
        assertEquals(origin, clientData.getString("origin"))

        val att = Authenticator.unb64(response.getString("attestationObject"))
        // {"fmt": "none", "attStmt": {}, "authData": h'...'}: a 3-entry map led by the text "fmt" then "none".
        assertEquals(0xa3, att[0].toInt() and 0xff)
        assertArrayEquals(Cbor.encode("fmt") + Cbor.encode("none") + Cbor.encode("attStmt") + byteArrayOf(0xa0.toByte()), att.copyOfRange(1, 19))

        val authData = Authenticator.unb64(response.getString("authenticatorData"))
        assertArrayEquals(Authenticator.sha256("10.0.2.2.nip.io".toByteArray()), authData.copyOfRange(0, 32))
        assertEquals(Authenticator.FLAG_UP or Authenticator.FLAG_UV or Authenticator.FLAG_AT, authData[32].toInt())
        // AAGUID (16) then the credential id length and the id itself.
        val idLen = ((authData[53].toInt() and 0xff) shl 8) or (authData[54].toInt() and 0xff)
        assertArrayEquals(Authenticator.unb64(id), authData.copyOfRange(55, 55 + idLen))
        assertEquals(-7, response.getInt("publicKeyAlgorithm"))

        val ext = res.getJSONObject("clientExtensionResults")
        assertTrue(ext.getJSONObject("prf").getBoolean("enabled"))
        assertTrue(ext.getJSONObject("prf").getJSONObject("results").has("first"))
        assertTrue(ext.getJSONObject("credProps").getBoolean("rk"))
        assertEquals("e2e@rediacc.test", store.get(id)!!.userName)
    }

    @Test
    fun registrationWithoutPrfEvalOnlyReportsEnabled() {
        val res = JSONObject(Authenticator(MemoryCredentialStore()).register(creation("{}"), origin))
        val prf = res.getJSONObject("clientExtensionResults").getJSONObject("prf")
        assertTrue(prf.getBoolean("enabled"))
        assertFalse(prf.has("results"))
    }

    @Test
    fun aRelyingPartyWithoutEs256IsRefused() {
        val noEs256 = creation().replace("""{"type":"public-key","alg":-7}""", """{"type":"public-key","alg":-257}""")
        assertThrows(AuthenticatorException::class.java) { Authenticator(MemoryCredentialStore()).register(noEs256, origin) }
    }

    @Test
    fun anAssertionVerifiesUnderTheRegisteredKeyAndBumpsTheCounter() {
        val store = MemoryCredentialStore()
        val auth = Authenticator(store)
        val reg = JSONObject(auth.register(creation(), origin))
        val id = reg.getString("id")
        val spki = Authenticator.unb64(reg.getJSONObject("response").getString("publicKey"))
        val pub = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(spki))

        assertEquals(listOf(id), auth.candidates(request(id)).map { it.id })
        assertEquals(listOf(id), auth.candidates(request(null)).map { it.id })
        assertTrue(auth.candidates(request("b3RoZXI")).isEmpty())

        for (expected in 1..2) {
            val res = JSONObject(auth.assert(request(id), id, origin))
            val r = res.getJSONObject("response")
            val authData = Authenticator.unb64(r.getString("authenticatorData"))
            val clientData = Authenticator.unb64(r.getString("clientDataJSON"))
            val ok = Signature.getInstance("SHA256withECDSA").run {
                initVerify(pub)
                update(authData)
                update(Authenticator.sha256(clientData))
                verify(Authenticator.unb64(r.getString("signature")))
            }
            assertTrue("signature verifies", ok)
            assertEquals(Authenticator.FLAG_UP or Authenticator.FLAG_UV, authData[32].toInt())
            val counter = authData.copyOfRange(33, 37).fold(0) { acc, b -> (acc shl 8) or (b.toInt() and 0xff) }
            assertEquals(expected, counter)
            assertEquals("webauthn.get", JSONObject(String(clientData)).getString("type"))
            assertEquals("dXNlcg", r.getString("userHandle"))
        }
    }

    @Test
    fun theAssertionPrfIsStablePerCredentialAndSaltAndDiffersAcrossCredentials() {
        val auth = Authenticator(MemoryCredentialStore())
        val a = JSONObject(auth.register(creation("{}"), origin)).getString("id")
        val b = JSONObject(auth.register(creation("{}"), origin)).getString("id")
        fun first(id: String, prf: String = """{"eval":{"first":"$salt"}}""") =
            JSONObject(auth.assert(request(id, prf), id, origin))
                .getJSONObject("clientExtensionResults").getJSONObject("prf").getJSONObject("results").getString("first")
        assertEquals(first(a), first(a))
        assertNotEquals(first(a), first(b))
        val other = Authenticator.b64("other".toByteArray())
        assertNotEquals(first(a), first(a, """{"eval":{"first":"$other"}}"""))
        // evalByCredential wins over eval for the credential it names.
        assertEquals(first(a, """{"eval":{"first":"$salt"}}"""), first(a, """{"eval":{"first":"$other"},"evalByCredential":{"$a":{"first":"$salt"}}}"""))
    }

    @Test
    fun aCredentialOfAnotherRpIsRefused() {
        val auth = Authenticator(MemoryCredentialStore())
        val id = JSONObject(auth.register(creation(), origin)).getString("id")
        val elsewhere = request(id).replace("10.0.2.2.nip.io", "evil.example")
        assertThrows(AuthenticatorException::class.java) { auth.assert(elsewhere, id, origin) }
    }
}
