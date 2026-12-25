---
title: Kertakirjautuminen ja linkitetyt tilit
description: Kirjaudu Googlella, GitHubilla, Microsoftilla tai GitLabilla, linkitä nämä tilit yhteen Rediacc-tiliin ja ymmärrä, miten istunnot pysyvät sidottuina yhteen organisaatioon.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fi
sourceHash: "8e3fac202dd4dc98"
---

# Kertakirjautuminen ja linkitetyt tilit

Sosiaalisen kirjautumisen avulla portaaliin pääsee olemassa olevalla Google-, GitHub-, Microsoft- tai GitLab-tilillä. Se on käytettävissä kaikissa paketeissa. Palveluntarjoaja näkyy kirjautumissivulla vain, kun se on määritetty palvelimelle.

## Sosiaalinen kirjautuminen

1. Valitse kirjautumissivulla **Jatka palvelulla** ja palveluntarjoaja.
2. Palveluntarjoaja pyytää suostumuksen ja palauttaa sinut Rediacciin.
3. Lyhyt vahvistussivu osoitteessa **/account/sso/continue** viimeistelee kirjautumisen.

Jokaisen palveluntarjoajan on taattava sähköpostiosoite. Palveluntarjoajan tili, jonka osoitetta ei voi taata, hylätään:

- **Google.** Sähköpostin on oltava vahvistettu.
- **GitHub.** Tilillä on oltava vahvistettu ensisijainen sähköposti, ja tilin on oltava vähintään 7 päivää vanha.
- **Microsoft.** Henkilökohtaiset tilit ja työtilit hyväksytään. Tili tunnistetaan vuokraajan (tenant) ja objektitunnuksen perusteella, joten sama henkilö kahdessa vuokraajassa lasketaan kahdeksi tiliksi.
- **GitLab.** Sähköpostin on oltava vahvistettu palvelussa gitlab.com.

Tili tunnistetaan palveluntarjoajan pysyvällä tunnisteella, ei koskaan sähköpostin perusteella, joten sähköpostin vaihtaminen palveluntarjoajalla ei muuta sitä, mikä Rediacc-tili avautuu.

## Linkittäminen olemassa olevaan tiliin

Kun palveluntarjoajan sähköposti vastaa olemassa olevaa Rediacc-tiliä, mitään ei linkitetä automaattisesti. Linkitys valmistuu vasta jommankumman jälkeen:

- Selaimessa on jo kyseisen tilin istunto.
- Tilin sähköpostiosoitteeseen lähetetty 6-numeroinen koodi syötetään.

Jos sähköpostiosoitteella ei ole tiliä, tili luodaan siellä, missä rekisteröityminen on avoinna, ja osoite merkitään vahvistetuksi. [Suljetusta maasta](/fi/docs/installation#closed-countries) tiliä ei luoda. Maassa, jossa tili on vain työkäyttöön, sosiaalinen kirjautuminen ei luo tiliä: ensimmäiseen rekisteröitymiseen tarvitaan sähköpostiosoite ja vahvistus työkäytöstä. Yritystilassa toimivassa asennuksessa rekisteröityminen on suljettu ja sosiaalinen kirjautuminen on poissa käytöstä, kunnes omistaja ottaa sen käyttöön.

**Asetukset** luettelee linkitetyt tilit. Linkityksen poistaminen päättää kaikki istunnot, jotka kirjautuivat kyseisen palveluntarjoajan kautta. Ainoaa jäljellä olevaa kirjautumistapaa ei voi poistaa, joten ensin tarvitaan salasana tai toinen palveluntarjoaja.

## Tunnistetietojen lukitus

Sosiaalisella tilillä aloitetussa istunnossa ei voi suoraan muuttaa tunnistetietoja. Pyyntö vaihtaa salasana, rekisteröidä pääsyavain, ottaa kaksivaiheinen todennus käyttöön tai poistaa se käytöstä, vaihtaa sähköpostiosoite, käsitellä palautustietoja tai poistaa tilin linkitys hylätään koodilla 403 `LOCAL_FACTOR_REQUIRED`, kunnes istunnossa on osoitettu paikallinen todennustekijä. Tuore todennussovelluksen koodi tai pääsyavaintarkistus samassa istunnossa avaa lukituksen 10 minuutiksi. Kirjautumislinkki tai salasana ei kelpaa, eikä toisessa istunnossa tehty todennus oikeuta mihinkään.

Sosiaalisella tilillä aloitetut istunnot päättyvät lisäksi 12 tuntia kirjautumisen jälkeen toiminnasta riippumatta.

## Organisaatioon sidotut istunnot

Jokainen istunto kuuluu yhteen organisaatioon, joka valitaan kirjautuessa. Jos organisaatioita on useita eikä yhtään nimetä, istunto sidotaan viimeksi käytettyyn.

- Toista organisaatiota nimeävä pyyntö saa vastauksen 403 `ORG_SESSION_MISMATCH`, ja portaali lukitsee avatun konfiguraatiovaraston.
- Toisen organisaation valitseminen portaalin työtilavalikosta avaa uuden, kohteeseen sidotun istunnon ja päättää vanhan. Sosiaalisella tilillä aloitetussa istunnossa organisaatiota ei voi vaihtaa, ja oman kirjautumisen vaativa organisaatio vastaa 403 `SSO_REQUIRED` ja kirjautumisosoitteensa.
- Palvelimen mitätöimä istunto vastaa 401 `SESSION_REBIND`. Jos istunto on luotu ennen tätä sidontaa, siihen on kirjauduttava kerran uudelleen.

CLI muuttaa nämä vastaukset selkokielisiksi viesteiksi. Sellaisen jälkeen kirjaudu uudelleen komennolla `rdc auth login` tai viestissä olevalla kirjautumisosoitteella ja toista komento.
