package com.rediacc.app

import android.content.Context

/**
 * The selected server and the saved list, in the app's private SharedPreferences. The selection is read before the
 * Capacitor bridge is built (MainActivity), because the bridge's allowed origin is derived from it.
 */
class ServerStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var selected: String?
        get() = Origins.normalize(prefs.getString(KEY_SELECTED, null))
        set(value) {
            prefs.edit().apply {
                val norm = Origins.normalize(value)
                if (norm == null) remove(KEY_SELECTED) else putString(KEY_SELECTED, norm)
            }.apply()
        }

    var savedJson: String?
        get() = prefs.getString(KEY_SAVED, null)
        set(value) {
            prefs.edit().putString(KEY_SAVED, value).apply()
        }

    companion object {
        /**
         * The app link whose page is still to be loaded. While its server is not the selected one the shell shows the
         * picker with that server filled in; selecting a server settles it. Kept with the process only.
         */
        var link: String? = null

        private const val PREFS = "rediacc_servers"
        private const val KEY_SELECTED = "selected"
        private const val KEY_SAVED = "saved"
    }
}
