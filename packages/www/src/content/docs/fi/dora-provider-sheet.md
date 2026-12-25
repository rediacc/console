---
title: "DORA-palveluntarjoajatiedot"
description: "Palveluntarjoajan tiedot, jotka finanssiyhteisö kopioi DORA-tietorekisteriinsä: oikeudellinen identiteetti, palvelut, tietojen sijainnit, alihankkijat, ilmoitusajat ja sovellettava laki."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: fi
sourceHash: "2e99d5a345f79c07"
---

Tällä sivulla luetellaan, mitä [asetuksen (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) soveltamisalaan kuuluva finanssiyhteisö yleensä kopioi tietorekisteriinsä kolmantena osapuolena olevasta TVT-palveluntarjoajasta (täytäntöönpanoasetus (EU) 2024/2956, mallit B_02.02, B_05.01 ja B_05.02). Siinä kerrotaan, mitä Rediacc tarjoaa tällä hetkellä. Suunnitellut, vielä toimittamattomat asiat on merkitty suunnitelluiksi. Palvelun luokittelu, kriittisyyden arviointi ja itse rekisteri jäävät finanssiyhteisön vastuulle. Sääntelyn vastaavuudet löytyvät sivulta [NIS2 ja DORA](/fi/docs/legal-nis2-dora).

## Palveluntarjoajan tiedot

<!-- proof: provider-entity -->

| Kenttä | Arvo |
|---|---|
| Virallinen nimi | {{legalName}} |
| Rekisteröintimaa | Viro |
| Rekisteri | {{registerName}} |
| Rekisterikoodi | {{registryCode}} |
| EUID | Vahvistetaan Viron kaupparekisterin otteesta; toimitetaan pyynnöstä |
| ALV-tunniste | {{vatNumber}} |
| Rekisteröity osoite | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Viro |
| LEI | Ei ole |

## Palvelut ja tietojen sijainnit

<!-- proof: region-hosts -->

### Palvelut ja rekisterin palvelutyypit

| Palvelu | Mikä se on | Rekisterin palvelutyyppi |
|---|---|---|
| Rediaccin ylläpitämä tilipalvelu | Tiliportaali ja API osoitteessa `<region>.rediacc.cloud`: kirjautuminen, organisaatiot, jatkuvat tilaukset, lisenssien myöntäminen, salattu konfiguraatiovarasto, Rediaccin ylläpitämä varmuuskopiotila, poikkeamatietueet, Rediaccin ylläpitämä komentopalvelu ja Tekoälyavustaja. | S19, palveluntarjoajan ylläpitämä palvelu |
| On-premise-ohjelmisto | `rdc`-CLI ja palvelimella toimiva Rediacc-agentti, joita finanssiyhteisö ajaa omilla koneillaan. Säilöjen tiedot pysyvät näillä koneilla. | S13 (ohjelmistolisenssi) sekä S03 (TVT-projektinhallinta ja tuki), kun tuki hankitaan |

Se, mitkä rivit pätevät, riippuu siitä, mitä finanssiyhteisö käyttää. Rekisterin tyypit ovat ehdotettu vastaavuus. Yhteisö tekee lopullisen valinnan omien rekisterisääntöjensä mukaan.

### On-premise-vaihtoehto

Säilöt, niiden Docker-daemonit ja niiden tiedot toimivat finanssiyhteisön käyttämillä koneilla, ja `rdc` tavoittaa ne SSH:n yli. Rediacc käsittelee käytössä olevien säilöjen tietoja vain, kun yhteisö käyttää [Rediaccin ylläpitämää komentopalvelua](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) tai Tekoälyavustajaa. Jos käytössä ovat Rediaccin ylläpitämät varmuuskopiot, Rediacc säilyttää ne salattuina asiakkaan hallussa olevilla avaimilla. Rediaccin ylläpitämän tilipalvelun käyttö on lisenssi-, konfiguraatio- ja varmuuskopio-ominaisuuksille edelleen valinnaista. Katso [Arkkitehtuuri](/fi/docs/architecture) ja [Tietosuvereniteetti](/fi/docs/legal-data-sovereignty).

### Tietojen sijainnit

Tili sijaitsee yhdellä alueella ja pysyy siellä. Alue valitaan rekisteröitymisen yhteydessä, eikä sitä voi muuttaa myöhemmin.

| Alue | Verkkotunnus | Sijainti | Sijoittelun takuu |
|---|---|---|---|
| Eurooppa | `eu.rediacc.cloud` | Euroopan unioni | Konfiguraatio, Rediaccin ylläpitämät varmuuskopiot ja auditointitiedostot säilytetään EU:n lainkäyttöalueella, Cloudflaren toteuttamana. Tietokannan sijoittelu on sijaintivihje. |
| Yhdysvallat | `us.rediacc.cloud` | Itäinen Pohjois-Amerikka | Sijaintivihjeet, parhaan kyvyn mukaan |
| Aasian ja Tyynenmeren alue | `asia.rediacc.cloud` | Aasian ja Tyynenmeren alue | Sijaintivihjeet, parhaan kyvyn mukaan |

Sijainnit ovat Cloudflaren alueita, eivät nimettyjä datakeskuksia. Aasian ja Tyynenmeren alueen tapahtumasähköpostit lähtevät EU:n päätepisteestä. Tarkemmat tiedot ovat sivulla [Data-alueet](/fi/docs/data-regions).

## Alihankkijat ja ilmoitusajat

<!-- proof: dpa-subprocessors -->

### Alihankkijat

Luettelo vastaa [tietojenkäsittelysopimuksen](/fi/data-processing-agreement) kohtaa 7. Kaikki ovat Rediaccin suoria alihankkijoita (ketjun taso 1). Tietojenkäsittelysopimus ei nimeä syvempiä tasoja.

| Alihankkija | Maa | Taso | Tehtävä |
|---|---|---|---|
| Cloudflare, Inc. | Yhdysvallat; maailmanlaajuinen verkko | 1 | Tiliportaalin ja API:n ylläpito (Workers), tilitietokanta (D1), Rediaccin ylläpitämä varmuuskopiotila ja objektitallennus (R2), sisällönjakelu, DNS, lomakkeiden bottisuojaus (Turnstile), ylläpidetyn komentopalvelun ja tekoälyavustajan kontit sekä tapahtumaraporttien tallennus (Analytics Engine). Vain jos asiakas on hyväksynyt Rediacc AI:ta koskevan tekstin: keskustelun välittäminen Anthropicille (AI Gateway) sekä näiden pyyntöjen loki ilman kysymyksiä ja vastauksia |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | AWS-alue, joka palvelee tilin aluetta | 1 | Tapahtumasähköpostien, kuten kirjautumislinkkien, ilmoitusten ja laskujen, toimittaminen |
| Hostinger | Euroopan unioni (virtuaalipalvelimet) | 1 | Telemetrian ja havainnoitavuuden päätepiste, joka vastaanottaa telemetriatietoja ja palvelulokeja |
| Anthropic Ireland, Limited | Irlanti; käsittely Yhdysvalloissa, Euroopassa, Aasiassa ja Australiassa, tallennus Yhdysvalloissa; turvallisuustarkistuksia, tukea ja tietoturvapoikkeamia varten myös muissa maissa, joissa Anthropic tai sen konserni toimii | 1 | Vain jos asiakas on hyväksynyt Rediacc AI:ta koskevan tekstin: keskusteluun vastaaminen tekoälymallilla |

Mallintarjoaja, jonka asiakas yhdistää tekoälyavustajaan tai omaan tekoälyagenttiinsa, ei ole alihankkija, koska asiakas valitsee sen ja asiakkaalla on sopimus sen kanssa. Rediacc AI:n palveluntarjoajat ovat alihankkijoita, koska Rediacc valitsee ne ja Rediaccilla on sopimus niiden kanssa.

### Ilmoitusajat

| Tapahtuma | Aika |
|---|---|
| Alihankkijan lisääminen tai vaihtaminen | Vähintään 30 päivää ennen muutosta päivittämällä tietojenkäsittelysopimus ja ilmoittamalla tilin sähköpostiosoitteeseen. Kohtuullinen vastustus tässä ajassa voi johtaa kyseisten palvelujen päättämiseen ja ennakkoon maksettujen maksujen palauttamiseen. Rediacc AI:n osalta omistaja tai ylläpitäjä antaa luvan kahdelle Rediacc AI:ta koskevassa tekstissä nimetylle yritykselle hyväksymällä tekstin, ja ne voivat toimia siitä hetkestä alkaen. |
| Olennainen muutos käyttöehtoihin | Vähintään 30 päivää ennen voimaantuloa |
| Hinnanmuutos | Vähintään 30 päivää (kuukausilaskutus) tai 60 päivää (vuosilaskutus) ennen laskutusjaksoa, jolla sitä sovelletaan |
| Olennaisen sopimusrikkomuksen korjaaminen ennen päättämistä | 30 päivää tekstimuotoisen ilmoituksen jälkeen |
| Tilin tietojen vienti päättymisen jälkeen | 30 päivän kuluessa, sitten poisto aktiivisista järjestelmistä |
| Tietoturvapoikkeama Rediaccilla | Ennakkovaroitus 24 tunnin ja ilmoitus 72 tunnin kuluessa, molemmat laskettuna siitä, kun Rediacc sai tiedon, sekä loppuraportti yhden kuukauden kuluessa ilmoituksesta. Katso [Tietoturvapoikkeamien käsittely](/fi/docs/security-incident-response). |

DORA-profiilia käyttäville organisaatioille annettava ensi-ilmoitus parhaan kyvyn mukaan 4 tunnin kuluessa siitä, kun Rediacc sai tiedon, on suunniteltu mutta ei vielä toimitettu. Se pysyy parhaan kyvyn mukaisena pyrkimyksenä, ei takuuna, kunnes on olemassa nimetty varahenkilö ja toinen hälytysreitti. Siihen asti 24 tunnin ennakkovaroitus koskee jokaista organisaatiota.

## Sovellettava laki

<!-- proof: terms-governing-law -->

Käyttöehtoihin sovelletaan Viron tasavallan lakia. Jollei ehtojen riitojenratkaisumääräyksistä muuta johdu, Harjun piirioikeudella (Harju Maakohus) Tallinnassa on yksinomainen toimivalta. Välimiesmenettelyä koskeva kohta koskee vain asiakkaita, joiden pääasiallinen toimipaikka on Yhdysvalloissa.

## Poikkeamailmoitukset ja yhteystiedot

<!-- proof: stage-deadlines -->

### Yhteystiedot poikkeamia varten

| Tarkoitus | Yhteystieto |
|---|---|
| Tietoturvapoikkeamat ja haavoittuvuusilmoitukset | [security@rediacc.com](mailto:security@rediacc.com) |
| Sopimus-, tietosuoja- ja alihankkijakysymykset | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediaccin poikkeamailmoitukset tavoittavat asianomaisen organisaation omistajat, ylläpitäjät ja tietoturvayhteyshenkilön portaalissa ja sähköpostitse. Erillinen DORA-yhteysosoite organisaatiota kohti on suunniteltu mutta ei vielä toimitettu.

### Suunniteltu mutta ei vielä toimitettu

- Parhaan kyvyn mukainen ensi-ilmoitus 4 tunnin kuluessa tiedon saamisesta DORA-profiilia käyttäville organisaatioille.
- DORA-yhteysosoite organisaatiota kohti poikkeamailmoitusten vastaanottajaksi.
- DORA-poikkeamaraporttien luonnokset komission malleissa finanssiyhteisön omaa raportointia varten.
- Rediaccin yksilöintitiedot (virallinen nimi, rekisterikoodi, EUID, LEI, jos sellainen on) painettuina jokaiseen poikkeamailmoitukseen.

### Mikä jää finanssiyhteisön vastuulle

- Tietorekisteri ja sen kriittisyyden arviointi.
- Poikkeamien luokittelu ja päätös siitä, mitä toimivaltaiselle viranomaiselle ilmoitetaan.
- Tämän sivun ulkopuoliset sopimusehdot, testausohjelma ja ylimmän hallintoelimen tiedot.
