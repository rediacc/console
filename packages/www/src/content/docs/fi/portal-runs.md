---
title: "Portaalin ajot"
description: "Viimeisten 30 päivän historia: jokainen koneilla ajettu komento sekä suodattimet, tulos, vaiheet ja linkki tietoihin."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: fi
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portaalin ajot

Ajot on komentohistoria osoitteessa **/account/console/runs**. Jokaisesta komennosta, jonka organisaation suorittaja ajaa, jää rivi, joten konetta ei tarvitse nimetä. Epäonnistunut ajo ja heti valmistunut ajo näkyvät luettelossa kuten muutkin.

## Suodatinpainikkeet

Neljä suodatinpainiketta rajaa luetteloa. Täsmälleen yksi on kerrallaan valittuna, ja valinnan vaihtaminen aloittaa luettelon alusta uusimmasta ajosta:

- **Omat** näyttää sisään kirjautuneen käyttäjän käynnistämät ajot. Se on valittuna, kun sivu avataan.
- **Tiimi** näyttää käyttäjän tiimin ajot.
- **Käynnissä** näyttää ajot, jotka ovat vielä kesken.
- **Epäonnistuneet** näyttää epäonnistuneina päättyneet ajot.

Taulukon yläpuolella oleva tekstikenttä suodattaa ladattuja rivejä komennon, koneen tai säilön mukaan.

## Ajoluettelo

Rivit näkyvät uusimmasta alkaen, 25, 50 tai 100 sivulla, ja niitä selataan painikkeilla **Edellinen** ja **Seuraava**. Sivu ei näytä kokonaismäärää, koska organisaation kaikkien ajojen laskeminen maksaisi enemmän kuin luettelosta on hyötyä. Nykyinen sivu luetaan uudelleen muutaman sekunnin välein, joten käynnissä oleva rivi pysyy suorittajan tahdissa ilman uudelleenlatausta.

Jokaisella rivillä näkyy:

- **Komento**, komennon polku, esimerkiksi `repo up` -ajo.
- **Kone**, jolla se ajettiin; tyhjä, jos ajo ei nimennyt konetta.
- **Tila** merkkinä: Käynnissä, Irrotettu, Onnistui, Varoituksia, Epäonnistui, Peruutettu tai Kadonnut. Kadonnut tarkoittaa, että suorittaja lakkasi raportoimasta ajosta, joten sen lopputulosta ei tiedetä.
- **Alkanut** suhteellisena aikana.
- **Vaiheet**, pinottu palkki ajolle, jonka vaiheista on mitattu kesto. Kun sen avaa, vaiheet luetellaan hitaimmasta alkaen.
- **Ajon tiedot**, linkki [ajon omalle sivulle](/fi/docs/portal-run-detail).

Kun mikään ajo ei vastaa valittua painiketta ja tekstiä, taulukko kertoo sen eikä näytä rivejä. Ajoja säilytetään 30 päivää, minkä jälkeen ne poistetaan, joten vanhempaa historiaa ei näytetä.
