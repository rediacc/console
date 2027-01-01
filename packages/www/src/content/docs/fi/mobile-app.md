---
title: "Mobiilisovellus"
description: "Hälytykset selaimessa ja sovelluskaupan sovelluksessa, palvelinasetus, lukituksen avaus puhelimella ja Rediacc-sovelluksen allekirjoittamattomat testiversiot."
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: fi
sourceHash: "3f0caea4971b12db"
---

# Mobiilisovellus

Rediacc-sovellus on ohut natiivikuori verkkoportaalin ympärillä. Se avaa sen palvelimen portaalin, jolla tili on, joten jokainen näkymä vastaa kyseistä palvelinta.

## Hälytykset

Hälytyksissä on vain tunnisteita, ei koskaan säilöjen dataa, ja ne avaavat nimeämänsä hyväksynnän, tapauksen tai automatisoidun keskustelun.

- **Selainhälytykset** toimivat kaikissa asennuksissa. Portaalin voi asentaa selaimesta sovelluksena, ja selain näyttää järjestelmäilmoituksen, vaikka välilehti olisi suljettu. Ota ne käyttöön asetuskortista.
- **Sovelluskaupan sovelluksen hälytykset** ovat natiiveja ilmoituksia, jotka lähetetään Rediaccin pilvestä. Yrityksen itse ylläpitämät asennukset välittävät niitä vasta, kun ylläpitäjä ottaa välityksen käyttöön. Välitys kuljettaa asennuksen tunnisteen ja satunnaiselta näyttävän tunnisteen, ei koskaan sisältöä.

## Palvelimen valinta

Ensimmäisessä näkymässä kysytään, millä Rediacc-palvelimella tili on. Rediaccin pilvi tarjoaa alueet eu, us ja asia. Rediaccia itse ylläpitävä yritys antaa oman osoitteensa, esimerkiksi `https://portal.example.com`. Osoite tarkistetaan palvelimen julkisista tiedoista ja sen API-versiosta ennen tallentamista. Voit tallentaa useita palvelimia, ja sovellus avaa valitun.

## Lukituksen avaus puhelimella

Konfiguraation lukitus avataan puhelimen pääsyavaimella. Avain avataan puhelimessa, eikä palvelin näe sitä koskaan. Omalla palvelimella iOS kirjautuu järjestelmän verkkotodennusnäkymän kautta palvelimen omilla sivuilla.

## Allekirjoittamattomat versiot

Testiversiot ovat allekirjoittamattomia, kunnes sovelluskauppatilit ovat olemassa: Androidin debug-APK, Android-paketti (bundle) ja iOS-simulaattoriversio. [Lataussivu](/fi/downloads) luettelee ne SHA-256-tarkistussummineen, ja version tarkistussumma on syytä tarkistaa ennen asentamista. Android-versiot ajetaan emulaattorissa testitunnistetietojen tarjoajan kanssa, joten lukituksen avaus testataan ilman fyysistä puhelinta.
