package com.rediacc.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The native half of the server picker (packages/mobile/src/shell.ts). Selecting a server, or returning to the
 * picker, recreates the activity so the bridge is rebuilt around the new origin.
 */
@CapacitorPlugin(name = "ServerShell")
class ServerShellPlugin : Plugin() {
    private val store by lazy { ServerStore(context) }

    @PluginMethod
    fun getState(call: PluginCall) {
        val out = JSObject()
        out.put("selected", store.selected)
        out.put("saved", store.savedJson)
        out.put("link", ServerStore.link)
        call.resolve(out)
    }

    @PluginMethod
    fun saveList(call: PluginCall) {
        store.savedJson = call.getString("json") ?: "[]"
        call.resolve()
    }

    @PluginMethod
    fun select(call: PluginCall) {
        val origin = Origins.normalize(call.getString("origin"))
        if (origin == null) {
            call.reject("not an https origin")
            return
        }
        store.selected = origin
        // A link to a page of another server is dropped with the choice of this one.
        if (!Origins.sameOrigin(Origins.appLink(ServerStore.link), origin)) ServerStore.link = null
        call.resolve()
        activity.runOnUiThread { activity.recreate() }
    }

    @PluginMethod
    fun openPicker(call: PluginCall) {
        store.selected = null
        call.resolve()
        activity.runOnUiThread { activity.recreate() }
    }

    @PluginMethod
    fun retry(call: PluginCall) {
        call.resolve()
        activity.runOnUiThread { activity.recreate() }
    }
}
