---
title: "Turvallisuusmalli: konsoli, koneet ja selain"
description: "Miten komentopalvelu, koneiden kulkuluvat ja selain suojaavat salaisuuksia ja mitä mikään rakenne ei voi estää."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: fi
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Turvallisuusmalli: konsoli, koneet ja selain

Tällä sivulla kerrotaan, mikä suojaa verkkokonsolista ajettua komentoa, miten ihmiset pääsevät koneille ja mitä selain vartioi. Laajempi malli kuvataan sivulla [Turvallisuusmalli](/fi/docs/security-model).

## Komentopalvelu

Komentopalvelu ajaa komentoja [verkkokonsolille](/fi/docs/web-console) ([Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)).

- Selain todentaa palvelun allekirjoitetun avaimen, joka on kiinnitetty verkkosovellukseen ja CLI:hin, ennen kuin se sinetöi sille mitään.
- Se, mitä selain sinetöi, on sidottu istuntoon, organisaatioon ja kohteeseen.
- Istunnot päättyvät 30 minuutin toimettomuuden jälkeen ja viimeistään 8 tunnin kuluttua.
- Jokainen komento ja sen tuloste kulkevat sinetöityinä selaimen ja komentopalvelun välillä, joten niiden välissä oleva tilipalvelin kuljettaa vain salatekstiä.
- [Seuraava osio](#what-the-hosted-command-service-opens-and-for-how-long) kertoo, mitä Rediaccin ylläpitämä komentopalvelu avaa.
- Kone, jolle ei ole tallennettu isäntäidentiteettiä, hylätään, kunnes ylläpitäjä tallentaa identiteetin kerran: lue se ja vahvista.

## Mitä Rediaccin ylläpitämä komentopalvelu avaa ja kuinka pitkäksi aikaa

Konfiguraatio tallennetaan salattuna, erillisinä osina. Selain tai `rdc` antaa Rediaccin ylläpitämälle komentopalvelulle avaimet niihin osiin, jotka tietty toiminto avaa, sinetöityinä kyseiselle palvelulle. Palvelu avaa nämä osat työmuistiinsa. Kun ne ovat auki, ne ovat palvelun sisällä luettavissa. Rediaccin ylläpitämä komentopalvelu ei koskaan saa organisaation avainta.

| Toiminto | Mitä palvelu avaa | Mihin asti |
|---|---|---|
| Koneeseen tai säilöön kohdistuva komento | Kyseinen kone tai säilö ja se, mistä se riippuu, niihin kuuluvien säilöjen tunnistetietoineen ja salaisuuksineen. Aina myös perusosat: tilimerkintä, oletusasetukset, konfiguraation SSH-avain, infrastruktuuriasetukset ja tilaosa (verkkojen tunnisteet, ja siinä voi olla varmennetietoja) sekä luettelo kopioista, jotka rdc on jättänyt koneille | Komento on päättynyt, ja samoin jokainen työ, jonka etenemistä se seuraa |
| Komento, joka ei nimeä yhtään konetta tai säilöä, kuten `repo list` kaikista koneista | Kaikki koneet, kaikki säilöt salaisuuksineen, tietovarastot, klusterit, varmuuskopiointisuunnitelmat, pilvipalveluntarjoajien tunnukset ja perusosat. Ei Cloudflaren DNS-tunnusta eikä tekoälypalveluntarjoajien avaimia | Sama |
| Itse konfiguraatioon kohdistuva komento, kuten `config show` tai `config set` | Koko konfiguraatio, kaikkien tekoälypalveluntarjoajien avaimet mukaan lukien. Muutama näistä komennoista avaa vähemmän. `backup store key set` ja `backup store key remove` avaavat vain nimeämänsä varaston avaimen | Sama |
| Tekoälychat | Koko konfiguraatio, jonka varassa chat toimii: SSH-avaimet, kaikkien säilöjen tunnistetiedot ja salaisuudet, pilvipalveluntarjoajien tunnukset sekä Cloudflaren DNS-tunnus. Tieto poistetuista säilöistä pysyy selaimessa. Samoin siellä pysyvät avaimet, joilla voi poistaa asiakkaan omissa varmuuskopiovarastoissa. Tekoälypalveluntarjoajien avaimista vain käytössä oleva, eikä yhtään, kun malli on Rediaccin tarjoama | Vastaus on päättynyt, ja jokainen sen käynnistämä työ ja taustatehtävä on päättynyt |
| Tekoälypalveluntarjoajan testi, malliluettelo ja puhesyöte | Vain tämä palveluntarjoaja: sen avain, osoite ja asetukset | Vastaus on päättynyt |
| Ajastettu ajo, valvomaton aikaikkuna tai koneavain | Hyväksytyt koneet ja säilöt sekä perusosat. Ei pilvipalveluntarjoajien tunnuksia eikä tekoälypalveluntarjoajien avaimia | Ajo on päättynyt. Käynnissä oleva tehtävä voi jatkua ikkunan jälkeen, jos ikkunan avannut henkilö valitsee niin, mutta ei koskaan sen jälkeen, kun hyväksyntä on vanhentunut |
| Etä-MCP:n kautta yhdistetty tekoäly | Valtuutuksen koneet ja säilöt salaisuuksineen (kaikki, jos valtuutus ei aseta rajoitusta) sekä perusosat. Ei pilvipalveluntarjoajien tunnuksia eikä tekoälypalveluntarjoajien avaimia | Valtuutus on päättynyt, uudempi versio on korvannut sen tai palvelu on siirtynyt lepotilaan. Osat pysyvät auki kutsujen välillä |
| Itse ylläpidetty komentopalvelu tai `rdc` ilman valitsinta `--proxy` | Rediaccin ylläpitämää komentopalvelua ei käytetä, eikä se avaa mitään. Rediacc ei saa konfiguraatiosta luettavia avaimia eikä salaisuuksia | Ei koske tätä |

- Jotkin komennot avaavat enemmän kuin nimeämänsä koneen, tietovaraston tai klusterin, koska ne vertaavat sitä muuhun konfiguraatioon:
  - Kaikki säilöt salaisuuksineen: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Poistetut säilöt, joita säilytetään yhä: `machine prune`, `repo deleted list`, `repo delete --purge-backups` sekä `repo undelete`, joka palauttaa yhden niistä
  - Kaikki koneet: `cluster create`, `cluster scale`, `cluster destroy`
  - Kaikki tietovarastot: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflaren DNS-tunnus: `cluster create`, `cluster destroy`, `machine infra push`
- Palvelu saa myös avaimet, jotka avaavat konfiguraation ja organisaation käytännön, sekä avaimen, joka tarkistaa, mikä vaihe hyväksyttiin. Yksikään niistä ei avaa muuta konfiguraation osaa.
- Palvelulla ei ole avainta, jolla konfiguraation voisi tallentaa. Se palauttaa jokaisen muutoksen, ja selain tai `rdc` tarkistaa ja tallentaa sen. Etä-MCP:n kautta tehty muutos odottaa sinetöitynä, kunnes ihminen hyväksyy sen selaimessa.
- Rediaccin ylläpitämän komentopalvelun kautta luotu säilö saa avaimensa siellä; palvelu palauttaa avaimen sinetöitynä eikä tallenna kopiota.
- Hyväksyntää odottava tekoälychat ei pidä hallussaan mitään, ellei sen käynnistämä työ ole yhä käynnissä. Odottava taustatehtävä pitää konfiguraation hallussaan, kunnes se päättyy.
- Tiimin chat ei avaa organisaation jaettua konfiguraatiota, lukuun ottamatta sitä yhtä tekoälypalveluntarjoajaa, jota chat käyttää siitä.
- Taulukossa mainitun ajan jälkeen mikään ei enää käytä avattuja osia. Muistia ei ylikirjoiteta sillä hetkellä.
- Jotkin komennot kirjoittavat yhden SSH-avaimen väliaikaiseen tiedostoon yhteyden muodostamisen ajaksi ja poistavat tiedoston sen jälkeen.
- Mikään kontti ei palvele kahta organisaatiota.
- Ajastetun ajon hyväksyntä on sinetöitynä tilipalvelimella, kunnes se vanhenee.
- Valitsimella `--proxy` `rdc` toimii sen komentopalvelun kautta, johon se on osoitettu, joko Rediaccin ylläpitämän tai itse ylläpidetyn.

Tämä osio koskee konfiguraatiota. [Tietosuojaselosteessa](/fi/privacy-policy) kerrotaan, mitä chatteja, komentojen tuloksia ja toimintaraportteja Rediacc käsittelee.

## Pääsy koneille

Ihmiset pääsevät koneille lyhytikäisillä koneiden kulkuluvilla: SSH-varmenteilla, jotka ovat voimassa noin 8 tuntia ja jotka myöntää ylläpitäjien hallussa oleva varmentaja. Poistettu jäsen menettää pääsyn koneille, kun kulkulupa vanhenee, tai heti hätäkatkaisulla.

## Selaimessa

- Organisaation avain pysyy yhden taustasäikeen (worker) sisällä, eikä sitä voi viedä ulos.
- Sivut näyttävät salaisuudet peitettyinä ja paljastavat yhden arvon kerrallaan 2 minuutiksi.
- Tiukka sisällön suojauskäytäntö (CSP) sallii skriptit vain verkkosovelluksen omasta alkuperästä.

## Mitä mikään rakenne ei voi estää

- Kehittäjätyökalut käyttäjän omassa selaimessa, kun lukitus on avattu.
- Skripti, joka toimii sivulla, kun lukitus on avattu.
- Epäluotettavan palvelimen tarjoama haitallinen verkkosovellus.
- Selainlaajennukset, joilla on pääsy sivulle.

## Aiheeseen liittyvää

- [Turvallisuusmalli](/fi/docs/security-model)
- [Verkkokonsoli](/fi/docs/web-console)
- [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)
