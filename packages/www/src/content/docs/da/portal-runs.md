---
title: Kørsler i portalen
description: "Historikken for de sidste 30 dage: hver kommando, der er kørt på maskinerne, med filtre, resultat, trin og et link til detaljerne."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: da
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Kørsler i portalen

Kørsler er historikken over kommandoer under **/account/console/runs**. Hver kommando, som organisationens executor kører, efterlader en række, så du behøver ikke angive en maskine på siden. En mislykket kørsel og en kørsel, der blev færdig med det samme, står på listen som alle andre.

## Filterchips

Fire chips indsnævrer listen. Der er altid præcis én aktiv, og når du skifter, starter listen forfra fra den nyeste kørsel:

- **Mine** viser de kørsler, som den bruger, der er logget ind, har startet. Den er valgt, når du åbner siden.
- **Team** viser kørslerne fra brugerens team.
- **Kører** viser de kørsler, der stadig er i gang.
- **Mislykkede** viser de kørsler, der endte med en fejl.

Tekstfeltet over tabellen filtrerer de indlæste rækker efter kommando, maskine eller repository.

## Listen over kørsler

Rækkerne vises med de nyeste først, 25, 50 eller 100 pr. side, og du bladrer med **Forrige** og **Næste**. Siden viser ikke et samlet antal, fordi det ville koste mere at tælle alle organisationens kørsler, end listen er værd. Den aktuelle side læses igen med få sekunders mellemrum, så en kørende række følger med executoren, uden at du genindlæser siden.

Hver række viser:

- **Kommando**, kommandostien, for eksempel en `repo up`-kørsel.
- **Maskine**, den maskine, den kørte på, tom for en kørsel uden maskine.
- **Tilstand** som et mærke: Kører, Frakoblet, Gennemført, Advarsler, Mislykket, Annulleret eller Mistet. Mistet betyder, at executoren holdt op med at rapportere kørslen, så resultatet er ukendt.
- **Startet** som en relativ tidsangivelse.
- **Trin**, en stablet bjælke for en kørsel, der har rapporteret trin med tidsmåling. Åbner du den, vises trinene med de langsomste først.
- **Detaljer om kørslen**, et link til [kørslens egen side](/da/docs/portal-run-detail).

Når ingen kørsel matcher chippen og teksten, skriver tabellen det i stedet for at vise rækker. Kørsler opbevares i 30 dage og slettes derefter, så ældre historik vises ikke.
