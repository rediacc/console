---
title: Välityspalvelin ja suorittaja
description: Miten selaimen ja kevyen asiakasohjelman komennot suoritetaan komentopalvelun kautta, joka todistaa identiteettinsä ennen kuin sille lähetetään mitään
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: fi
sourceHash: "fdd407b762b26c62"
---

# Välityspalvelin ja suorittaja

Oletuksena `rdc` toimii ylläpitäjän koneella omalla konfiguraatiollaan ja SSH-avaimillaan ja muodostaa yhteyden palvelimiin suoraan. Välityspalvelinmalli jakaa tämän kahtia: kevyeen asiakasohjelmaan (thin client) ja **komentopalveluun** (suorittajaan), joka tekee työn. [Verkkokonsolin](/fi/docs/web-console) Aja-painike ja CLI:n `--proxy`-valitsin ovat molemmat kevyitä asiakasohjelmia ja puhuvat samaa protokollaa.

## Komentopyyntö

Kevyt asiakasohjelma lähettää komennon tunnisteen (sen polun CLI:n komentoluettelossa, esimerkiksi `repo up`) ja parametrit. Komentopalvelu hakee komennon samasta luettelosta ja suorittaa sen omalla SSH-yhteydellään. Tuloste virtaa takaisin asiakasohjelmalle.

Komentopalvelu on CLI, joka on käynnistetty palvelimeksi komennolla `rdc serve`, jommallakummalla kahdesta sijoitustavasta:

- **`--mode daemon`** toimii organisaation hallinnoimalla isäntäkoneella ja rekisteröidään kuten mikä tahansa CLI (katso [Rekisteröinti ja synkronointi](/fi/docs/config-storage-sync)). SSH ei koskaan poistu organisaation verkosta, eikä yksikään Rediaccin järjestelmä näe salaisuuksia. Se tarvitsee ympäristömuuttujassa `REDIACC_TOKEN` tilin tunnuksen, jolla on käyttöalueet `proxy:exec` ja `audit:write` ja jonka on luonut omistaja tai ylläpitäjä, ja se kuuntelee osoitteessa `127.0.0.1`, ellei `--host` määrää toisin. Muu kuin loopback-osoite hylätään, ellei anneta valitsimia `--tls-cert` ja `--tls-key`, jolloin taustapalvelu käyttää HTTPS:ää, joten bearer-tunnukset eivät koskaan kulje verkossa selväkielisinä.
- **`--mode container`** toimii kontissa, jota Rediacc ylläpitää kullakin alueella. Jokaisella organisaatiolla on oma kontti. Se ei säilytä konfiguraation avainta. Se avaa työnsä aikana konfiguraation osia työmuistiinsa: [mitä se avaa ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Rediaccin ylläpitämät istunnot

Rediaccin ylläpitämä komentopalvelu ei koskaan saa organisaation avainta.

1. **Todistettu identiteetti.** Palvelu allekirjoittaa istuntotarjouksensa, ja selain tai CLI tarkistaa allekirjoituksen asiakasohjelmaan sisäänrakennetuilla avaimilla. Muutettu tarjous ei läpäise tarkistusta, eikä siihen lähetetä mitään.
2. **Sidottu istunto.** Yhdelle istunnolle, organisaatiolle ja kohteelle lähetetty aineisto ei avaudu toisessa.
3. **Konfiguraation osien avaimet.** Jokaista komentoa varten asiakasohjelma lähettää komennon, sen hyväksynnän ja avaimet niihin konfiguraation osiin, jotka palvelu avaa sitä varten. Palvelu pitää nämä osat hallussaan, kunnes komento on päättynyt. Tekoälychatilla, ajastetuilla ajoilla ja etä-MCP:llä on [omat sääntönsä](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Sinetöity tuloste.** Tuloste palautetaan salattuna, joten tilipalvelin ja reunapalvelin kuljettavat vain salatekstiä.
5. **Rajat.** Istunto päättyy 30 minuutin toimettomuuden jälkeen, viimeistään 8 tunnin kuluttua ja kun konfiguraatio lukittuu selaimessa.

Istunto kuuluu yhdelle valtuutukselle ja yhdelle tiimille. Kahteen tiimiin kuuluva käyttäjä saa kaksi istuntoa ja kaksi konfiguraatiota, eikä yhden tiimin konfiguraatiota koskaan tarjota toiselle. Valtuutus on voimassa 30 minuuttia viimeisestä käytöstä. Kun suorittaja ei enää tunne istuntoa (`EXECUTOR_SESSION_UNKNOWN`, esimerkiksi uudelleenkäynnistyksen jälkeen), CLI avaa uuden ja toistaa komennon kerran.

Vaarallisten komentojen mukana on hyväksyntä, jonka jäsen on allekirjoittanut hyväksyntäavaimellaan juuri kyseiselle komennolle, ja palvelu suorittaa kunkin hyväksynnän vain kerran. Valvomaton työ, kuten ajastetut rutiinit ja agenttien valtuutukset, saa sille hyväksytyt koneet ja säilöt sekä konfiguraation SSH-avaimen, asetukset ja tilaosan.

## Konfiguraation muutokset

Komento, joka lisää säilön konfiguraatioon, kuten `repo create` tai `repo fork`, tallentaa muutoksen konfiguraatiovarastoon ennen kuin koskee koneeseen. `repo delete` tekee ensin työn koneella ja muuttaa konfiguraatiota vasta sen jälkeen. Jos tätä muutosta ei voida tallentaa, merkintä jää paikalleen, ja toinen `rdc repo delete` ilman valitsinta `--proxy` selvittää asian. Rediaccin ylläpitämällä palvelulla ei ole avainta, jolla konfiguraation voisi tallentaa. Se palauttaa muutoksen, ja selain tai `rdc` tarkistaa ja tallentaa muutoksen sen rajoissa, mitä jäsenen tiimi saa muuttaa. Toiselta laitteelta samanaikaisesti tullut muutos yhdistetään ja yritetään uudelleen. Etä-MCP:n kautta tehty muutos odottaa sinetöitynä, kunnes ihminen hyväksyy sen selaimessa. Jos uutta säilöä ei voida tallentaa, komento pysähtyy ennen mitään työtä koneella ja ilmoittaa `CONFIG_WRITE_UNAVAILABLE` tai `CONFIG_WRITE_FAILED`, joten yhtään taltiota tai haaraumaa ei synny ilman merkintää konfiguraatiossa. Aikakatkaisu tai katkennut yhteys ei koskaan poista säilön merkintää, jonka työ voi olla vielä käynnissä. Muuttava komento epäonnistuu myös virheellä `AUDIT_UNAVAILABLE`, kun sen auditointitapahtumaa ei voida toimittaa.

## Mitä välityspalvelimen kautta voi suorittaa

Jokaisella luettelon komennolla on `proxyCapable`-merkintä, ja komentopalvelu valvoo sitä riippumatta siitä, mitä asiakasohjelma lähettää.

| Komennon laji | Toimii välityspalvelimen kautta |
|---|:---:|
| Konetason ei-vuorovaikutteiset komennot (käyttöönotto, varmuuskopiointi, tila, lokit) | Kyllä |
| Konfiguraatiotason komennot, jotka sopimuksessa on merkitty etäkäyttöön (kuten `config show`, `config set`, `machine add`) | Kyllä |
| Konfiguraatiotason komennot, joita ei ole merkitty (kuten `config edit`; verkkokonsoli ohjaa nämä konfiguraatioeditoriinsa) | Ei |
| Vuorovaikutteiset (päätteet, VS Code -istunnot) | Ei, TTY:tä ei ole |
| Asiakasohjelman puolella tehtävät siirrot, kuten `rdc repo sync` | Ei, suorittajalla ei ole pääsyä asiakasohjelman tiedostoihin |

Verkkokonsoli lukee samaa merkintää päättäessään, saako komento Aja-painikkeen.

## Hyväksyntä pääsyavaimella `--proxy`-valitsimen kanssa

Kun komento vaatii pääsyavaimen, esimerkiksi alkuperäisen sovelluksen muutos, `rdc --proxy` tulostaa hyväksyntäsivun linkin, QR-koodin ja täsmäytyskoodin ja jää odottamaan. Sivulla näkyy sama täsmäytyskoodi, ja koodeja verrataan ennen vahvistamista. Hyväksyntä koskee täsmälleen tätä komentoa, joka suoritetaan sen jälkeen kerran. Kysymyksen esittävä komento päättyy muuttamatta mitään. Myöntävä vastaus käynnistää uuden suorituksen, jolla on oma hyväksyntänsä. Joitakin komentoja ei voi hyväksyä näin, ja ne hylätään. Näitä ovat komennot, jotka eivät nimeä palvelinta, kuten klusterin tai tietovaraston komennot, sekä `rdc repo migrate`. Tekoälyagentilta tai ilman päätettä ajettavalta skriptiltä ei kysytä.

## Tunnetut koneet ja pääsy

Komentopalvelu torjuu koneen, jolle ei ole kirjattu isäntäidentiteettiä (`SSH_HOST_KEY_UNPINNED`). Kirjaa se kerran komennolla `rdc machine scan-keys <machine>` tai vahvista sormenjälki verkkokonsolissa. Koneiden kulkuluvat, lähdeosoiterajoitukset ja niihin liittyvät virheet kuvataan sivulla [Suorittajan pääsy ja koneiden kulkuluvat](/fi/docs/proxy-and-executor-access).

## Työt

Jokainen konetason komento suoritetaan koneella työnä, joten katkennut yhteys ei koskaan pysäytä tekemistä. Lyhyet työt palauttavat tuloksensa samassa pyynnössä, ja pidemmät palauttavat työn tunnisteen, jolla tilaa voi kysellä tai valmistumista odottaa. Katso [Työt, tiketit ja tilakyselyt](/fi/docs/proxy-and-executor-jobs).

## Aiheeseen liittyvää

- [Verkkokonsoli](/fi/docs/web-console)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Turvallisuusmalli](/fi/docs/security-model)
