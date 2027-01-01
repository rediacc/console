---
title: "Agenttitoiminnot"
description: "Löydökset, tiimivahti, automatisoidut keskustelut, kokonaisuuden tunnisteet ja palautteen antaminen Rediaccin verkkoportaalissa."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: fi
sourceHash: "65ce84b8bfcd76de"
---

Agenttitoiminnot muuttavat tiimin koneiden ongelmat työksi, jonka tiimi näkee ja jota se voi hoitaa. Jokainen tarkistusten löytämä ongelma, kuten pysähtynyt kontti tai myöhässä oleva varmuuskopio, avaa yhden jaetun keskustelun. Tietoturvatiedote avaa sen sijaan tapauksen, ja sen keskustelu alkaa, kun jäsen valitsee **Korjaa tekoälyllä**. Ongelmia etsivät tarkistukset ovat deterministisiä eivätkä kutsu mitään mallia. Malli ajetaan vasta, kun ihminen napsauttaa.

## Löydökset

Jokainen ongelma on löydös, jolla on lähde (advisory, health, backup, forensics tai feedback), koodi, vakavuus (info, warning, error tai critical) ja kohde. Löydös on avoin, korjattavana, korjattu, torkutettu tai ohitettu. Kun löydös poistuu, sen keskustelu merkitään ratkaistuksi ja säilytetään.

Jokainen koodi kuuluu korjausluokkaan, joka rajaa agentin itsenäisyyttä:

- **Automaattisesti turvallinen.** Vähäriskiset korjaukset, kuten kontin uudelleenkäynnistys tai käyttämättömien levykuvien siivous. Ne ajetaan, kun tiimin jäsen on paikalla, sekä [valvomattoman aikaikkunan](/fi/docs/agentic-operations-unattended) aikana.
- **Automaattinen varmuuskopion kanssa.** Ajetaan vasta onnistuneen tilannevedoksen jälkeen ja kun ihminen on vastannut kysymyskorttiin.
- **Vain ihmisen ajettavaksi.** Keskustelu näyttää tarkan komennon eikä koskaan aja sitä.

Tiedotteiden korjaukset eivät ole koskaan automaattisia ([Tietoturvatiedotteet](/fi/docs/security-advisories)).

Palvelimella on vain koodit, vakavuudet, tilat ja tiivistetyt kohteet. Säilöjen nimet, konttien nimet ja lokirivit pysyvät salatussa keskustelun sisällössä, jonka voi lukea vain, kun konfiguraation lukitus on avattu. Varmuuskopioinnin virhe saapuu syykoodina, ja sen vapaamuotoinen selite salataan koneella.

## Ota tiimivahti käyttöön

1. Tiimin ylläpitäjä avaa tiimin asetukset.
2. Aseta tarkistusväli: pois käytöstä (oletus), 15 minuuttia, 30 minuuttia, 1 tunti tai 4 tuntia.

Tarkistukset ajetaan sellaisen tiimin jäsenen selaimessa, jolla on konsoli auki ja lukitus avattuna, eikä mitään ajeta ilman tällaista jäsentä. Kun väli on 1 tunti, klo 9.10 pysähtynyt kontti avaa keskustelun klo 10.10 mennessä. Vain yksi avattu istunto kerrallaan ajaa tarkistuksia.

## Automatisoidut keskustelut

Jokainen uusi tai muuttunut avoin löydös avaa tai päivittää yhden keskustelun, joka alkaa deterministisellä tekstillä, kuten kontilla, paluukoodilla ja viimeisillä lokiriveillä. Automatisoidut keskustelut jaetaan tiimille, ja ne näkyvät keskusteluhistorian **Automatisoidut**-osiossa Kiinnitetyt-osion yläpuolella.

Vastaus on suostumus, joka käynnistää mallin käytössä olevalla tekoälypalveluntarjoajalla. Automaattisesti turvallisessa korjauksessa **Korjaa** merkitsee löydöksen koko tiimille korjattavana olevaksi ja avaa sen keskustelun. Avustaja kysyy jäseneltä ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä ([Avustajan keskustelu](/fi/docs/ai-console#assistant-chat)).

## Kokonaisuuden tunnisteet

Kokonaisuuden tunnisteet nimeävät säilössä ajettavat osat, kuten nginx, postgres tai php. Niiden avulla tietoturvahälytykset ohjataan oikealle tiimille. Ne tallennetaan salaamattomina, ja ne valitaan kiinteästä osaluettelosta.

1. Valitse säilössä **Ehdota tunnisteita**. Lyhyt agenttikeskustelu lukee compose-tiedostot, levykuvat ja käynnissä olevat prosessit. Tunniste tarvitsee näytöksi käynnissä olevan prosessin, levykuvan kerroksen tai asennetun paketin, ja jokaisen mukana on yksi rivi näytöstä.
2. Hyväksy, muokkaa tai hylkää jokainen tunniste. Mitään ei tallenneta ennen sitä.
3. Voit myös lisätä ja poistaa osia luettelosta käsin ilman agenttia.

## Anna palautetta

**Anna palautetta** on viestikentän plusvalikossa. Suorittajan kaatumisen, epäonnistuneen vuoron tai sivuvirheen jälkeen keskustelu näyttää lisäksi kortin, joka tarjoaa sitä, eikä mallia kutsuta ennen kuin korttia napsautetaan. Agentti esittää muutaman kysymyksen ja laatii sitten raportin, josta arkaluonteiset tiedot on siivottu pois. Mitään ei lähetetä ennen kuin luonnos on hyväksytty.

Keskustelupalkin alla oleva rivi ”Rediacc käyttää tekoälyä ja voi tehdä virheitä.” linkittää tälle sivulle.

## Aiheeseen liittyvää

- [Valvomaton aikaikkuna ja koneavain](/fi/docs/agentic-operations-unattended)
- [Tietoturvatiedotteet](/fi/docs/security-advisories)
- [Tekoäly verkkoportaalissa](/fi/docs/ai-console)
