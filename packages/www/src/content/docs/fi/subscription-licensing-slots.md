---
title: "Koneet ja klusterit"
description: "Kuinka monta konetta lisenssi kattaa, miksi uusi kone on maksuton ensimmäiset 7 päivää, mitä rajan ylittyessä tapahtuu ja miten klusterit lasketaan."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: fi
sourceHash: "fe45ab4fe73577b3"
---

# Koneet ja klusterit

Lisenssi kattaa enintään 5 konetta, joilla asiakkaan sovellukset toimivat, kaikki samaan aikaan. Uusi kone on maksuton ensimmäiset 7 päivää, joten lyhyt testi, siirto tai korvaaminen toisella koneella ei vaadi ylimääräistä lisenssiä. Lisenssien määrä pakettia kohti on [hinnastosivulla](/fi/pricing).

## Miten kone lasketaan

<!-- proof: machine-limits, machine-judgement -->

- Kone lasketaan mukaan kahdeksannesta päivästä alkaen ensimmäisen sovelluslisenssinsä jälkeen, niin kauan kuin jollakin sen sovelluksella on lisenssi, jonka uusimispäivä ei ole vielä mennyt.
- Uusia koneita voi olla samaan aikaan niin monta kuin paketti kattaa, eikä koskaan yli 100, ellei tilauksessa toisin mainita. Seuraavalla koneella uusi työ evätään eikä mitään luoda. Asiakkaan omien tietojen palauttaminen toimii siellä silti; vanhemmalla `rdc`-versiolla päivitä se ensin.
- Kone lasketaan sen laitteisto- ja järjestelmäidentiteetin perusteella. Uudelle laitteistolle siirretty kone pysyy samana koneena, jos sen lisenssi päivitetään 40 päivän kuluessa lisenssin myöntämisestä tai, maksuttomassa paketissa, jossa ei ole koskaan maksettu, 72 tunnin kuluessa myöntämisestä. Uudelleen asennettu järjestelmä on uusi kone.
- Kone, joka vain säilyttää lähetettyä kopiota, jota ei ole koskaan käynnistetty, ei tule lasketuksi mukaan.

| Paketti | Katettavat koneet | Uudet koneet samaan aikaan |
|---|---|---|
| Free-tili | 2 | 2 |
| Professional, maksuton ehdot täyttäville | 3 (1, kunnes hyväksyntä on valmis) | 3 (1) |
| Professional | 5 lisenssiä kohti | sama määrä |
| Business | 5 lisenssiä kohti | sama määrä, enintään 100 |
| Enterprise | 5 lisenssiä kohti tai tilauksen määrä | 100 tai tilauksen määrä |

## Koneen poistaminen

<!-- proof: new-work-judgement -->

Poista kone, jota ei enää käytetä, niin sen paikka vapautuu heti. Kaikki sillä jatkaa toimintaansa: sovellukset, lisenssien uusimiset, varmuuskopiot ja asiakkaan omien tietojen palauttaminen. Vain uusi työ odottaa siellä 7 päivää. Jos kone on 7 päivän kuluttua edelleen käytössä, se palaa itsestään ja lasketaan taas. Sammutettu kone pysyy poistettuna. Omistaja tai ylläpitäjä voi poistaa minkä tahansa koneen ja perua sen 24 tunnin sisällä. Koneen ensimmäisten 7 päivän aikana myös sen lisännyt voi poistaa sen ja perua poiston samalla tavalla.

## Rajan ylittyessä

<!-- proof: machine-judgement, new-work-judgement -->

Kun koneita on enemmän kuin paketti kattaa, mikään käynnissä oleva ei pysähdy eikä lisämaksua peritä.

| Milloin | Mikä odottaa | Mikä jatkuu |
|---|---|---|
| Siitä päivästä, jona kone lasketaan ja paketti on täynnä | Uusi työ ylimääräisillä koneilla: luominen, kopiointi, sisäänsiirto, testipalautus | Käynnissä olevat sovellukset, uudelleenkäynnistykset, uusimiset, varmuuskopiot |
| 30 päivän jälkeen | Sama työ kaikilla koneilla | Samat sekä sovelluksen siirtäminen katetulle koneelle |
| Asiakkaan omien tietojen palauttaminen | Ei odota koskaan. Vanhemmalla `rdc`-versiolla päivitä se ensin | Toimii kaikilla koneilla, myös poistetulla |
| Takaisin paketin rajoissa, kun kone on poistettu tai lisenssi lisätty | Ei mikään | Kaikki, heti |

Ylimääräisiä ovat viimeksi lisätyt koneet, ellei omistaja tai ylläpitäjä valitse muita. Omistaja saa sähköpostin uuden, ylimääräiseksi jäävän koneen 5. päivänä, päivänä jona paketti ylittyy sekä 7 ja 23 päivää sen jälkeen. Kolmessa viimeisessä nimetään ylimääräiset koneet ja päivä, josta alkaen uusi työ odottaa kaikilla koneilla. Tuo jakso alkaa sähköpostista, joka koskee paketin ylittymistä. Jos määrä näyttää väärältä, vastaa sähköpostiin tai kirjoita [tukeen](/fi/contact): ihminen tarkistaa sen. Vastaukseen asti mikään työ ei odota määrän takia, ja 30 päivän laskenta keskeytyy.

## Säilöjen lisenssien kuukausittaiset myöntämiset

Portaalin Käyttö-sivu ja `rdc plan status -m <machine>` näyttävät kuluvan kalenterikuukauden (UTC) määrän. Sovellus lasketaan kerran konetta ja kuukautta kohden. Uutta lisenssiä sille samalla koneella, esimerkiksi komennolla `rdc plan refresh`, ei lasketa. Myöskään koneen omia uusimisia ja epäonnistuneita yrityksiä ei lasketa.

## Klusterit

Klusterointi on osa Enterprise-sopimusta, jonka saa sertifioidulta paikalliselta kumppanilta tai suoraan Rediaccilta. Se ei ole itsepalveluna valittava ominaisuus.

1. **Solmu on kone.** Itse klusteria ei lasketa, mutta jokainen sovelluksia ajava solmu lasketaan.
2. **Rakentaminen on maksutonta.** Klusterin luominen, solmujen liittäminen ja ohjaustason pystyttäminen eivät vaadi lisenssiä. Solmu lasketaan, kun sille sijoitetaan sovellus, ja sen ensimmäiset 7 päivää ovat maksuttomat kuten millä tahansa koneella.
3. **Klusterin haarauma olemassa oleville solmuille** ei lisää konetta. Jokainen haarautetun klusterin säilö saa oman lisenssinsä ensimmäisellä käyttökerralla.
4. **Klusterin pienentäminen** tai tuhoaminen vapauttaa sen solmujen paikat.
5. **Kasvu ei pysäytä mitään.** Klusteri, jossa on enemmän solmuja kuin paketti kattaa, jatkaa toimintaansa. Uusi työ odottaa kohdassa [Rajan ylittyessä](#over-the-limit) kuvatulla tavalla.

Klustereiden koneiden määrä sovitaan tilauksessa. Aloita keskustelu sivulta [Ota yhteyttä](/fi/contact).

## Aiheeseen liittyvää

- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
- [Lisenssien uusiminen koneilla](/fi/docs/subscription-licensing-renewal)
