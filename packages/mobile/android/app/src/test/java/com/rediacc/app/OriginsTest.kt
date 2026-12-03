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
}
