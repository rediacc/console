---
title: "Data-alueet"
description: "Missä tilin tiedot säilytetään, mitä kullakin alueella taataan ja miten tietojen alueellinen sijainti toimii."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: fi
sourceHash: "5f34880b7a0065fa"
---

# Data-alueet

Tili luodaan yhdelle data-alueelle, ja sen tiedot säilytetään kyseisen alueen tallennustilassa. Valinta on pysyvä: tiliä ei voi siirtää toiselle alueelle, eikä siirtopolkua ole. Alueen tulisi määräytyä sen mukaan, missä tietojen on lain mukaan sijaittava, ei sen mukaan, missä palvelimet nyt ovat.

## Alueet

| Alue | Verkkotunnus | Sijainti |
|---|---|---|
| Eurooppa (EU) | `eu.rediacc.cloud` | Euroopan unioni |
| Yhdysvallat (US) | `us.rediacc.cloud` | Itäinen Pohjois-Amerikka |
| Aasia ja Tyynenmeren alue | `asia.rediacc.cloud` | Aasia ja Tyynenmeren alue |

Sijainti on Cloudflaren alue, ei datakeskuskaupunki, eikä yhdysvaltalainen Cloudflare lupaa tiettyä kaupunkia.

Tuote toimii `rediacc.cloud`-verkkotunnuksissa. Dokumentaatio ja markkinointisivusto ovat osoitteessa `www.rediacc.com`. Sen aluevalitsin ehdottaa rekisteröitymisen yhteydessä aluetta kävijän sijainnin perusteella ja ohjaa kirjautumisen yhteydessä tilin alueelle lyhyen lähtölaskennan jälkeen, jonka voi keskeyttää. Yritykset, joilla on oma asennus, käyttävät valitsimen vaihtoehtoa ”Enterprise-asiakas?”. Alueen selvittämiseksi lähetetään vain sähköpostiosoitteen verkkotunnus, ja osoitetta käytetään vain kirjautumissivun esitäyttämiseen.

## Mitä pysyy alueella

- **Tilin tiedot:** sähköposti, nimi, organisaatio, tiimijäsenyydet, koneiden nimet ja auditointiloki. Ne ovat Cloudflarella luettavissa.
- **Laskutus- ja tilaustiedot:** paketti, aktivoinnit ja myönnetyt lisenssit.
- **Salattu konfiguraatiodata:** salataan asiakaspäässä, eikä palvelin voi lukea sitä.
- **Rediaccin ylläpitämät varmuuskopiot:** salataan ennen lähettämistä avaimilla, jotka ovat asiakkaalla.
- **Tapahtumasähköpostit:** salasanan nollaukset, kirjautumislinkit ja ilmoitukset, lähetetään alueellisesta päätepisteestä. Aasia ja Tyynenmeren alue käyttää EU:n päätepistettä.

## Mikä on maailmanlaajuista

- **CLI:n julkaisutiedostot:** julkiset binäärit maailmanlaajuisessa CDN-verkossa.
- **Markkinointisivusto ja dokumentaatio:** jaetaan maailmanlaajuisesti reunapalvelimilta.

## Infrastruktuuri alueittain

| Osa | EU | US | Aasia ja Tyynenmeren alue |
|---|---|---|---|
| Tietokanta | Sijaintivihje: Itä-Eurooppa | Sijaintivihje: itäinen Pohjois-Amerikka | Sijaintivihje: Aasia ja Tyynenmeren alue |
| Konfiguraatioiden, varmuuskopioiden ja auditoinnin tallennustila | EU:n lainkäyttöalue (taattu) | Ei lainkäyttöaluetta (parhaan kyvyn mukaan) | Ei lainkäyttöaluetta (parhaan kyvyn mukaan) |
| Sähköposti | Frankfurt | Virginia | Frankfurt |

EU-alueella konfiguraatioiden, varmuuskopioiden ja auditointilokin tallennustila pysyy taatulla lainkäyttöalueella, ja Cloudflare valvoo tätä ehdottomana rajoituksena. Tietokannan sijoittelu sekä US-alueen sekä Aasian ja Tyynenmeren alueen tallennustila käyttävät sijaintivihjeitä, jotka toteutetaan parhaan kyvyn mukaan. Cloudflare ei takaa, että ne sijaitsevat vihjeen mukaisella alueella.

Cloudflare on edelleen yhdysvaltalainen yritys, johon sovelletaan Yhdysvaltain lakia. Jokaisessa paketissa, johon kuuluu tili, tilipalvelua voi myös ajaa omalla palvelimella: katso [On-premise-asennus](/fi/docs/on-premise).

Jokaisella alueella on oma tietokanta ja tallennustila, eikä alueiden välillä tehdä kyselyjä. Niiden välillä kulkee kolme tietovirtaa. Aasian ja Tyynenmeren alueen sähköpostit lähtevät EU:n päätepisteestä. Jokaisen alueen telemetria menee yhteen päätepisteeseen EU:ssa. Jos organisaatio on hyväksynyt Rediacc AI:ta koskevan tekstin, sen keskustelut kulkevat Cloudflaren maailmanlaajuisen verkon kautta Anthropicille. Anthropic voi käsitellä niitä Yhdysvalloissa, Euroopassa, Aasiassa ja Australiassa, ja se tallentaa tiedot Yhdysvalloissa. Tarkemmat tiedot ovat [tietojenkäsittelysopimuksessa](/fi/data-processing-agreement).

## Konfiguraation salaus

Konfiguraatiodata salataan asiakaspäässä ennen lähettämistä, joten palvelimella on vain salattua dataa. Yksi organisaatioavain salaa kaikki konfiguraatiot, ja jokainen jäsen avaa sen pääsyavaimella tai palautuskoodilla. Palvelimella ei koskaan ole tätä avainta. Katso [Konfiguraatiovarasto](/fi/docs/config-storage).

## Vaatimustenmukaisuuden tarkastukseen

- Käyttäjätili on täsmälleen yhdellä alueella.
- Jokaisella alueella on oma tietokanta ja tallennusbucket.
- Rediacc säilyttää organisaation avaimen vain sinetöidyssä muodossa eikä voi avata sitä. Rediaccin ylläpitämä komentopalvelu saa niiden konfiguraation osien avaimet, jotka se avaa ([mitkä osat ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Aiheeseen liittyvää

- [GDPR-vaatimustenmukaisuus](/fi/docs/legal-gdpr)
- [Tietosuvereniteetti](/fi/docs/legal-data-sovereignty)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Tilin hallinta](/fi/docs/account-management)
