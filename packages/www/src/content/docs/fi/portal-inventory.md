---
title: Portaalin inventaario
description: Inventaarion etusivu, jossa on käyttöpalkki varmuuskopiotilalle, koneille ja tekoälykrediiteille sekä yksi tilakortti konetta kohden.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fi
sourceHash: "3308d220a8f2548e"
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

## Pyydä lisää

Jokaisessa käyttöruudussa on organisaation ylläpitäjille **Pyydä lisää** -painike. Se avaa valintaikkunan, jossa kysytään haluttu määrä ja valinnainen huomautus. Lähettäminen jättää pyynnön, minkä jälkeen ruudussa näytetään painikkeen tilalla odottava määrä. Kutakin lajia kohden voi olla vain yksi pyyntö avoinna kerrallaan.
