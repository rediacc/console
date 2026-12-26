package com.rediacc.testprovider

import android.content.Context
import org.json.JSONObject

/** The provider's passkeys in its private SharedPreferences, one JSON entry per credential id. */
class PrefsCredentialStore(context: Context) : CredentialStore {
    private val prefs = context.getSharedPreferences("test_passkeys", Context.MODE_PRIVATE)

    override fun put(cred: StoredCredential) {
        val json = JSONObject()
            .put("rpId", cred.rpId)
            .put("userHandle", cred.userHandle)
            .put("userName", cred.userName)
            .put("privateKey", cred.privateKey)
            .put("prfSecret", cred.prfSecret)
            .put("counter", cred.counter)
        prefs.edit().putString(cred.id, json.toString()).commit()
    }

    override fun get(id: String): StoredCredential? = prefs.getString(id, null)?.let { parse(id, it) }

    override fun forRp(rpId: String): List<StoredCredential> =
        prefs.all.mapNotNull { (id, v) -> (v as? String)?.let { parse(id, it) } }.filter { it.rpId == rpId }

    private fun parse(id: String, raw: String): StoredCredential {
        val o = JSONObject(raw)
        return StoredCredential(
            id = id,
            rpId = o.getString("rpId"),
            userHandle = o.getString("userHandle"),
            userName = o.getString("userName"),
            privateKey = o.getString("privateKey"),
            prfSecret = o.getString("prfSecret"),
            counter = o.getLong("counter"),
        )
    }
}
