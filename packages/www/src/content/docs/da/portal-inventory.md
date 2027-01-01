---
title: "Maskinoversigten i portalen"
description: "Se med ét blik, om hver server har det godt: ét statuskort pr. maskine, og hvor meget backuplager, maskiner og AI-kreditter der er i brug."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: da
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Maskinoversigten i portalen

Maskinoversigt er portalens forside på **/account/dashboard**. Den besvarer to spørgsmål med et blik: hvor meget af planen der er i brug, og om hver maskine fungerer, som den skal.

## Forbrugsstriben

Striben over kortene har tre felter i denne rækkefølge:

- **Backuplager** viser det brugte hostede backuplager i forhold til planens kvote. Når maskiner melder om mislykkede sikkerhedskopier inden for de seneste 24 timer, viser feltet også antallet, og hvor mange maskiner der har svaret.
- **Maskiner** viser de maskiner, der tæller med, i forhold til det antal, planen dækker, og hvor mange der er nye. En ny maskine begynder at tælle efter 7 dage.
- **AI-kreditter** viser de resterende kreditter eller `Bruger din egen udbyder`, når organisationen kører sin egen modeludbyder.

Hvert felt udfyldes, når dets eget svar kommer, så et langsomt svar aldrig blokerer de andre.

## Maskinkort

Under striben får hver maskine i den oplåste konfiguration ét kort. Et kort for en online maskine viser:

- Målere for **Datastore**, **Hukommelse** og **Containere**.
- Operativsystem, antal vCPU'er og oppetid.
- Repositories grupperet efter tilstand: kørende, monteret eller stoppet.
- **Sikkerhedskopier**: antallet af repositories, der er sikkerhedskopieret og verificeret, alderen på den seneste kørsel og en advarsel, når et kørende repository ikke har nogen sikkerhedskopi.
- Mærkater for certifikater og deres næste udløb, det seneste scrub af lagerpladsen og gyldige licenser.

En maskine, der ikke svarer, viser et Offline-kort med et råd om at kontrollere, at den er tændt og kan nås. Opdateringsknappen på et kort genindlæser kun den maskine. **Vis maskine** åbner maskinens egen side.

Kortene kræver, at konfigurationen er låst op. Mens den er låst, viser siden i stedet beskeden om, at den er låst. Når planen ikke omfatter webkonsollen, viser siden et link til planen, og når den oplåste konfiguration ikke indeholder nogen maskine, siger den det.

## Siden for en maskine eller et repository

Begge sider begynder med, hvordan det står til. Tallene kommer fra selve maskinen, nogle sekunder efter at siden er åbnet.

Nedenunder står det, man oftest gør, for eksempel en kopi, en backup med test eller et kig i loggen. Denne maskine eller dette repository er allerede udfyldt. Derefter viser en maskines side dens repositories, og et repositorys side viser de seneste kørsler. Den fulde liste over kommandoer åbnes fra en linje længere nede.

**Navne uden en app** viser repositories, som konfigurationen nævner for en maskine, men som maskinen ikke har. **Fjern navnet** tjekker maskinen en gang til og spørger, før noget ændres.

## Anmod om mere

Hvert forbrugsfelt har en knap **Anmod om mere** for organisationens administratorer. Den åbner en dialog, hvor man angiver den ønskede mængde og eventuelt en note. Når man sender den, oprettes anmodningen, og feltet viser derefter den afventende mængde i stedet for knappen. Kun én anmodning af hver slags kan være åben ad gangen.
