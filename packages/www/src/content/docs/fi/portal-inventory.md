---
title: Portaalin inventaario
description: "Näe yhdellä silmäyksellä, onko jokainen palvelin kunnossa: tilakortti konetta kohden sekä käytössä oleva varmuuskopiotila, koneet ja tekoälykrediitit."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fi
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portaalin inventaario

Inventaario on portaalin etusivu osoitteessa **/account/dashboard**. Se vastaa yhdellä silmäyksellä kahteen kysymykseen: kuinka paljon paketista on käytössä ja onko jokainen kone kunnossa.

## Käyttöpalkki

Korttien yläpuolella olevassa palkissa on kolme ruutua tässä järjestyksessä:

- **Varmuuskopiotila** näyttää, paljonko Rediaccin ylläpitämää varmuuskopiotilaa on käytössä paketin kiintiöstä. Kun koneet ilmoittavat epäonnistuneista varmuuskopioinneista viimeisten 24 tunnin ajalta, ruutuun lisätään niiden määrä ja se, moniko kone vastasi.
- **Koneet** näyttää laskettavien koneiden määrän suhteessa paketin kattamaan määrään sekä uusien koneiden määrän. Uusi kone lasketaan mukaan 7 päivän jälkeen.
- **Tekoälykrediitit** näyttää jäljellä olevat krediitit tai tekstin `Käytössä oma palveluntarjoajasi`, kun organisaatio käyttää omaa mallipalveluntarjoajaansa.

Jokainen ruutu täyttyy, kun sen oma vastaus saapuu, joten hidas vastaus ei koskaan estä muita.

## Konekortit

Palkin alapuolella jokaisella avatun konfiguraation koneella on oma kortti. Verkossa olevan koneen kortissa näkyy:

- Mittarit **Tietovarasto**, **Muisti** ja **Kontit**.
- Käyttöjärjestelmä, vCPU:iden määrä ja käyntiaika.
- Säilöt tilan mukaan ryhmiteltyinä: käynnissä, liitetty tai pysäytetty.
- **Varmuuskopiot**: varmuuskopioitujen ja todennettujen säilöjen määrä, viimeisimmän ajon ikä ja varoitus, kun käynnissä olevalla säilöllä ei ole varmuuskopiota.
- Merkit varmenteille ja niiden seuraavalle vanhenemiselle, viimeisimmälle tallennustilan eheystarkistukselle ja voimassa oleville lisensseille.

Kone, joka ei vastaa, näkyy Ei yhteyttä -korttina, jossa kehotetaan tarkistamaan, että kone on päällä ja tavoitettavissa. Kortin päivityspainike lukee uudelleen vain kyseisen koneen. **Näytä kone** avaa koneen oman sivun.

Kortit edellyttävät, että konfiguraatio on avattu. Kun se on lukittuna, sivulla näytetään sen sijaan lukitusilmoitus. Kun pakettiin ei kuulu verkkokonsolia, sivulla näytetään linkki pakettiin, ja kun avatussa konfiguraatiossa ei ole yhtään konetta, sivu kertoo sen.

## Koneen tai säilön sivu

Molemmat sivut alkavat siitä, miten asiat ovat. Luvut tulevat koneelta itseltään muutaman sekunnin kuluttua sivun avaamisesta.

Alempana ovat yleisimmät toiminnot, kuten kopio, varmuuskopio testin kanssa tai vilkaisu lokiin. Tämä kone tai säilö on jo täytetty valmiiksi. Sen jälkeen koneen sivulla luetellaan sen säilöt ja säilön sivulla näkyvät sen viimeisimmät ajot. Kaikkien komentojen luettelo avautuu yhdeltä riviltä alempaa.

**Nimet ilman sovellusta** luettelee säilöt, jotka asetuksissa on nimetty koneelle mutta joita koneella ei ole. **Poista nimi** tarkistaa koneen vielä kerran ja kysyy vahvistuksen ennen kuin mitään muutetaan.

## Pyydä lisää

Jokaisessa käyttöruudussa on organisaation ylläpitäjille **Pyydä lisää** -painike. Se avaa valintaikkunan, jossa kysytään haluttu määrä ja valinnainen huomautus. Lähettäminen jättää pyynnön, minkä jälkeen ruudussa näytetään painikkeen tilalla odottava määrä. Kutakin lajia kohden voi olla vain yksi pyyntö avoinna kerrallaan.
