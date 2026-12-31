---
title: Kertakirjautuminen ja linkitetyt tilit
description: "Kirjautuminen Googlella, GitHubilla, Microsoftilla tai GitLabilla, organisaation oman OpenID Connect -palveluntarjoajan kautta tai SAML:n tai LDAP:n kautta itse ylläpidettävällä palvelimella. Kattaa myös linkitetyt tilit ja sen, miten istunnot pysyvät sidottuina yhteen organisaatioon."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fi
sourceHash: "df304669e9657c77"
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
- Toisen organisaation valitseminen portaalin työtilavalikosta avaa uuden, kohteeseen sidotun istunnon ja päättää vanhan. Sosiaalisella tilillä aloitetussa istunnossa organisaation vaihto onnistuu samalla tavalla. Organisaation kertakirjautumisella (SSO) aloitetussa istunnossa organisaatiota ei voi vaihtaa, ja oman kirjautumisen vaativa organisaatio vastaa 403 `SSO_REQUIRED` ja kirjautumisosoitteensa.
- Palvelimen mitätöimä istunto vastaa 401 `SESSION_REBIND`. Jos istunto on luotu ennen tätä sidontaa, siihen on kirjauduttava kerran uudelleen.

CLI muuttaa nämä vastaukset selkokielisiksi viesteiksi. Sellaisen jälkeen kirjaudu uudelleen komennolla `rdc auth login` tai viestissä olevalla kirjautumisosoitteella ja toista komento.

## Organisaation kertakirjautuminen

Rediaccin pilvipalvelussa organisaatio voi kirjata käyttäjänsä sisään oman OpenID Connect -tarjoajansa kautta. Kertakirjautuminen kuuluu paketteihin Professional-paketista ylöspäin.

1. Omistaja tai ylläpitäjä avaa portaalissa sivun **Kertakirjautuminen** ja syöttää tarjoajan myöntäjän (Issuer), Client ID:n ja Client secretin.
2. Samalla sivulla oleva kirjautumisosoitteen nimi määrittää osoitteen, jossa käyttäjät kirjautuvat sisään: `/account/login/<name>`.

Sivulla myös vahvistetaan organisaation verkkotunnukset TXT-tietueen avulla. SCIM, joka kuuluu paketteihin Business-paketista ylöspäin, antaa identiteetintarjoajan lisätä ja poistaa jäseniä. Sen tunnukset (tokenit) luodaan API:n kautta, koska portaalissa ei vielä ole niille sivua.

## SAML ja LDAP itse ylläpidettävällä palvelimella

[Itse ylläpidettävä palvelin](/fi/docs/on-premise) voi kirjata käyttäjät sisään yrityksen oman SAML-tarjoajan tai LDAP-hakemiston kautta. Rediaccin pilvipalvelu ei tarjoa kumpaakaan, eikä itse ylläpidettävä palvelin tarjoa sosiaalista kirjautumista. Kertakirjautuminen kuuluu paketteihin Professional-paketista ylöspäin.

Palvelin lukee molempien asetukset ympäristömuuttujistaan. Jos vain osa pakollisista muuttujista on asetettu, palvelin ei käynnisty, ja loki kertoo, mitä puuttuu. Komennon `rdc server install` tuottama compose-tiedosto ei välitä näitä muuttujia eteenpäin, joten jokainen käytössä oleva muuttuja lisätään sen `web`-palvelun `environment`-luetteloon.

**SAML** vaatii muuttujat `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` ja `PUBLIC_SITE_URL`. Kirjautumissivulla näkyy sen jälkeen painike, joka vie tarjoajan sivulle. Tarjoajaan määritetään nämä arvot:

| Tarjoajan asetus | Arvo |
|---|---|
| Entiteettitunnus (audience) | `https://<server>/account/api/v1/auth/saml` |
| Vastauksen osoite (ACS-URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Allekirjoitus | Väittämä (assertion) allekirjoitetaan, ei vain vastausta |
| Name ID | Pysyvä (persistent). Sähköpostiosoite tai tilapäinen tunnus hylätään. |
| Attribuutti | Sähköpostiosoite nimellä `email` tai `mail` |

**LDAP** vaatii muuttujat `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` ja `LDAP_BASE_DN`. Yhteys on aina salattu: `ldaps://` tai `ldap://`, jossa `LDAP_START_TLS=true`. `LDAP_CA_CERT` nimeää yksityisen varmentajan, ja `LDAP_USER_FILTER` korvaa hakusuodattimen. Suodattimen on sisällettävä `{username}`, muuten palvelin ei käynnisty. Kirjautuminen on pyyntö `POST /account/api/v1/auth/ldap/login`, jossa annetaan `username` ja `password`. Kirjautumissivulla ei ole sille lomaketta.

Säännöt ovat molemmille samat:

- Vain palvelimen organisaation jäsenet voivat kirjautua, joten uusi henkilö kutsutaan ensin.
- Ensimmäisellä kirjautumisella tarjoajan tai hakemiston antama sähköpostiosoite yhdistetään jäseneen. Käyttäjät eivät saa voida muuttaa osoitetta siellä itse.
- Myöhemmät kirjautumiset perustuvat pysyvään tunnukseen, joten uusi nimi tai sähköpostiosoite ei muuta mitään.
- Istunto päättyy 12 tunnin kuluttua kirjautumisesta, ja [tunnistetietojen lukitus](/fi/docs/single-sign-on#the-credential-lock) on voimassa.

## Identiteetit kuuluvat yhdelle palvelimelle

Itse ylläpidettävä palvelin antaa itselleen tunnuksen ensimmäisen SAML- tai LDAP-kirjautumisen yhteydessä, ja jokainen siellä linkitetty identiteetti sisältää sen. Rediaccin pilvipalvelun identiteetti ei koskaan kirjaa ketään sisään itse ylläpidettävälle palvelimelle eikä päinvastoin, vaikka molemmat käyttäisivät samaa identiteetintarjoajaa. Molempia käyttävällä henkilöllä on kaksi erillistä tiliä.
