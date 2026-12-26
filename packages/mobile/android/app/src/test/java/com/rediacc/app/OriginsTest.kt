package com.rediacc.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OriginsTest {
    @Test
    fun normalizesHttpsOrigins() {
        assertEquals("https://eu.rediacc.cloud", Origins.normalize("https://eu.rediacc.cloud/account/x?y#z"))
        assertEquals("https://rediacc.example.com:8443", Origins.normalize("https://Rediacc.Example.com:8443/"))
        assertEquals("https://rediacc.example.com", Origins.normalize("https://rediacc.example.com:443"))
    }

    @Test
    fun refusesEverythingElse() {
        assertNull(Origins.normalize(null))
        assertNull(Origins.normalize(""))
        assertNull(Origins.normalize("http://rediacc.example.com"))
        assertNull(Origins.normalize("https://user:pw@rediacc.example.com"))
        assertNull(Origins.normalize("javascript:alert(1)"))
        assertNull(Origins.normalize("file:///etc/passwd"))
    }

    @Test
    fun sameOriginIsExact() {
        assertTrue(Origins.sameOrigin("https://eu.rediacc.cloud/account/", "https://eu.rediacc.cloud"))
        assertFalse(Origins.sameOrigin("https://eu.rediacc.cloud.evil.example/", "https://eu.rediacc.cloud"))
        assertFalse(Origins.sameOrigin("https://eu.rediacc.cloud:444/", "https://eu.rediacc.cloud"))
    }

    @Test
    fun deepLinkLoadsOnlyPortalPagesOfTheSelectedServer() {
        val origin = "https://rediacc.example.com:8443"
        val approve = "https://rediacc.example.com:8443/account/approve/1b4e28ba-2fa1-11d2-883f-0016d3cca427"
        assertEquals(approve, Origins.deepLink(approve, origin))
        assertNull(Origins.deepLink(approve, null))
        assertNull(Origins.deepLink(null, origin))
        assertNull(Origins.deepLink("https://rediacc.example.com/account/approve/x", origin))
        assertNull(Origins.deepLink("https://evil.example:8443/account/approve/x", origin))
        assertNull(Origins.deepLink("https://rediacc.example.com:8443/other", origin))
        assertNull(Origins.deepLink("https://rediacc.example.com:8443/account/../other", origin))
        assertNull(Origins.deepLink("https://rediacc.example.com:8443/account/%2e%2e/other", origin))
        assertNull(Origins.deepLink("https://rediacc.example.com:8443/account/%2E%2E/other", origin))
        assertNull(Origins.deepLink("http://rediacc.example.com:8443/account/", origin))
    }

    @Test
    fun appLinkNamesAnHttpsPortalPageOfAnyServer() {
        val page = "https://rediacc.example.com:8443/account/approve/r1"
        val server = "rediacc://open?url=https%3A%2F%2Frediacc.example.com"
        assertEquals(page, Origins.appLink("$server%3A8443%2Faccount%2Fapprove%2Fr1"))
        assertNull(Origins.appLink(null))
        assertNull(Origins.appLink(page))
        assertNull(Origins.appLink("rediacc://auth-callback?code=1"))
        assertNull(Origins.appLink("rediacc://open"))
        assertNull(Origins.appLink("rediacc://open?url=http%3A%2F%2Frediacc.example.com%2Faccount%2Fapprove%2Fr1"))
        assertNull(Origins.appLink("$server%2Fother"))
        assertNull(Origins.appLink("$server%2Faccount%2F..%2Fother"))
        assertNull(Origins.appLink("rediacc://open?url=%zz"))
    }
}

class RpIdsTest {
    @Test
    fun rpIdMustBeTheHostOrAParent() {
        assertTrue(RpIds.allowed("eu.rediacc.cloud", "eu.rediacc.cloud"))
        assertTrue(RpIds.allowed("rediacc.cloud", "eu.rediacc.cloud"))
        assertFalse(RpIds.allowed("evil.example", "eu.rediacc.cloud"))
        assertFalse(RpIds.allowed("ediacc.cloud", "eu.rediacc.cloud"))
        assertFalse(RpIds.allowed("cloud", "eu.rediacc.cloud"))
        assertFalse(RpIds.allowed(null, "eu.rediacc.cloud"))
    }

    @Test
    fun emptyRpIdFallsBackToTheHostAndMissingStaysMissing() {
        val host = "eu.rediacc.cloud"
        assertEquals("rediacc.cloud", RpIds.effective("rediacc.cloud", host))
        assertEquals(host, RpIds.effective("", host))
        assertNull(RpIds.effective(null, host))
        assertTrue(RpIds.allowed(RpIds.effective("", host), host))
        assertFalse(RpIds.allowed(RpIds.effective(null, host), host))
    }
}
