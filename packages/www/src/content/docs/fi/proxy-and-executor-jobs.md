---
title: "Työt, tiketit ja tilakyselyt"
description: "Miten konetason komennot ajetaan töinä, miten asiakasohjelma liittyy niihin uudelleen ja mitä jatkovaiheille tapahtuu"
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: fi
sourceHash: "5d54f2b562339fb8"
---

# Työt, tiketit ja tilakyselyt

Jokainen konetason komento ajetaan koneella työnä. Katkennut yhteys ei koskaan pysäytä työtä, ja mikä tahansa asiakasohjelma voi liittyä työhön uudelleen sen tunnisteella. Suoritusmalli kuvataan sivulla [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor).

## Liittymisikkuna

Suorittaja välittää työn tapahtumia enintään 20 sekuntia ja lähettää hiljaisina hetkinä sykesignaalin 10 sekunnin välein.

- Ikkunan aikana valmistuva työ palauttaa tuloksensa samassa pyynnössä.
- Pidempi työ palauttaa tilan `state: running` ja työn tunnisteen. Sitä ennen tulostetaan rivi, joka nimeää koneen ja mahdolliset päällekkäiset työt.

Sitten asiakasohjelma kyselee viimeksi näkemänsä rivin jälkeisiä tapahtumia, pidentää väliä tyhjien vastausten välillä ja voi peruuttaa työn. Molemmat kutsut noudattavat samaa käytäntöä kuin työn käynnistänyt komento.

## Töiden hallinta CLI:stä

Jokainen kutsu kirjoittaa tiketin CLI:n konfiguraatiohakemistoon.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` päättyy työn paluukoodilla. Jos työ onnistui mutta jokin jatkovaihe epäonnistui tai odottaa yhä, komento päättyy koodilla 1. Ctrl-C seurannan aikana lopettaa seurannan mutta ei peruuta työtä.

## Jatkovaiheet

Työn jälkeen tehtävä toimi, kuten tuloksen kirjaaminen konfiguraatioon tai luettelon tulostaminen, on **vaihe**, joka kirjataan tikettiin ja koneelle. Vaihe ajetaan kerran, siinä paikassa, joka ensimmäisenä näkee työn valmistuvan: itse komennossa, komennossa `rdc job wait`, seuraavan komennon tulostamassa ilmoituksessa tai suorittajan kyselyssä.

- Onnistumisvaihe ajetaan vain, kun työ onnistui. Epäonnistumisvaihe, kuten palautus aiempaan tilaan, ajetaan vain, kun työ epäonnistui tai peruutettiin.
- Liittymisikkunan aikana valmistuva työ suorittaa vaiheensa, vaikka asiakasohjelman yhteys olisi katkennut.
- Vaiheet ajetaan vain sille konfiguraatiolle, joka käynnisti työn. Muissa konfiguraatioissa näkyy `N steps pending for config <name>`.
- Seuraavan komennon ilmoitus ajaa odottavia vaiheita enintään 20 sekuntia, vain vuorovaikutteisissa tekstiajoissa. Valitsimilla `-o json` ja `-q` sekä MCP:ssä se ei aja mitään ja tulostaa stderr-virtaan `steps pending: rdc job wait <id>`.
- Vaihe, joka ajetaan komentonsa päätyttyä, ei tee mitään, jos se, mitä varten vaihe oli tarkoitettu, on sittemmin muuttunut. Ennen kuin vaihe poistaa jotain lopullisesti, se kysyy päätteen ääressä olevalta ihmiseltä; jos kukaan ihminen ei voi vastata, se ei poista sitä ja ilmoittaa ajettavan komennon.
- Kun vaiheet odottavat, palvelu toimii edelleen, mutta DNS-nimet, varmenteiden synkronointi, komennon `repo up` jälkeinen URL-luettelo, haarauman, siirretyn tai palautetun säilön varmuuskopioaikataulut ja seuraavan lähetyksen pohjatietue viivästyvät. `rdc job list` näyttää tekstin `steps pending`.

## Päällekkäiset työt

Käynnistys, joka on päällekkäinen samaan säilöön tai koneeseen kohdistuvan käynnissä olevan työn kanssa, tulostaa varoituksen ja komennon, jolla työhön voi liittyä. Kun päällekkäisyyskäytäntö kieltää käynnistyksen, komento päättyy koodilla 15 (`BUSY`), ja virheilmoituksessa luetellaan päällekkäiset työt.

## Komennot, jotka eivät ole töitä

Vuorovaikutteiset komennot (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), asiakaspään siirrot (`repo sync upload`, `download` ja `status`, `backup upload` ja `download`), `job`-komennot, `serve`, `cluster kubeconfig` ja `machine access push` eivät ole töitä. Komentojen `machine provision` ja `deprovision` paikalliset OpenTofu-osuudet ajetaan asiakaspäässä. Kaikki muut konetason komennot ovat töitä.

## Säilytys

| Työ | Säilytysaika |
|---|---|
| Valmistunut vain lukeva työ | 1 tunti |
| Muu valmistunut työ | 7 päivää |
| Työ, jolla on lunastamaton vaihe | 7 päivää |
| Käynnissä oleva työ | Ei koskaan kerätä pois |

Jonohakemistossa säilytetään enintään 2000 valmistunutta työtä ja 256 MiB, vanhimmat poistetaan ensin ja lunastamattomia vaiheita sisältävät työt ohitetaan. Keräys ajetaan työn käynnistyessä, enintään kerran tunnissa.

## Aiheeseen liittyvää

- [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)
- [Verkkokonsoli](/fi/docs/web-console)
- [Suorittajan pääsy ja koneiden kulkuluvat](/fi/docs/proxy-and-executor-access)
