---
title: "Fornyelse af licenser på maskiner"
description: "Hvordan maskiner fornyer deres egne licenser til uovervågede sikkerhedskopier, og hvordan du aflæser en blokeret sikkerhedskopiering."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: da
sourceHash: "eae778938efb6be3"
---

# Fornyelse af licenser på maskiner

Planlagte sikkerhedskopier kører uovervåget og kræver en licens, der ikke er udløbet. En forks licens gælder højst 7 dage, og maskinerne opbevarer ingen adgangsoplysninger til kontoen. Selvfornyelse lukker det hul: en maskine fornyer ud fra sin egen installerede licens, uden token og uden login.

## Sådan virker fornyelsen

Hver licens registrerer adressen på den kontoserver, der har signeret den. Maskinen viser sin installerede licens til den server, og serveren verificerer sin egen signatur og returnerer en ny licens med ny gyldighed. Maskinen installerer den og validerer den igen. En maskine, der betjener to kontoservere, fornyer hos hver af dem. Fornyelsen binder også licensen til maskinen igen, når en VM er migreret.

Hver planlagt sikkerhedskopiering forsøger først at forny licensen. Forsøget sker efter bedste evne, så et afslag, et netværksproblem eller en ældre Rediacc-agent forhindrer aldrig selve sikkerhedskopieringen. Licenserne kan også opdateres manuelt fra arbejdsstationen:

```bash
rdc plan refresh -m <machine>
```

Når du er logget ind, henter kommandoen maskinens licenser fra kontoen igen. Uden login fornyer maskinen selv de af sine egne licenser, der står til fornyelse, som før en sikkerhedskopiering.

Et repository med udløbet licens blokerer ikke de andre på den samme maskine.

## Hvorfor en fornyelse afvises

| Årsag | Løsning |
|---|---|
| Abonnementet er ophørt, suspenderet eller ude over sin respitperiode | Få faktureringen bragt i orden. Fornyelsen genoptages, når abonnementet er aktivt |
| Delegeringscertifikatet er udløbet eller tilbagekaldt | Forny certifikatet på on-premise-serveren |
| Maskinen passer ikke længere, og fristen på 40 dage er gået | Udsted licensen igen fra den aktuelle maskine |

En fornyelse afvises aldrig på grund af antallet af maskiner og heller ikke, fordi en maskine er fjernet.

En afvist fornyelse lader den installerede licens være urørt, og maskinen bliver ved med at køre på den, indtil den udløber endegyldigt.

## Aflæs en blokeret sikkerhedskopiering

Når licenskontrollen afviser en sikkerhedskopiering, registrerer maskinen det. Kontrollér med:

```bash
rdc machine status <machine> --licenses
```

Kolonnen `backups` viser `BLOCKED` med årsagen, og den samme tekst udskrives under tabellen som en fejl. Kolonnen `renewed` viser resultatet af den seneste uovervågede fornyelse, inklusive serverens afslagskode, som skelner mellem et faktureringsproblem og et certifikatproblem. En vellykket fornyelse eller en sikkerhedskopiering, der består kontrollen, fjerner markeringen. Du skal ikke kvittere for noget.

## Relateret

- [Hvad hver handling kræver](/da/docs/subscription-licensing-operations)
- [Maskiner og klynger](/da/docs/subscription-licensing-slots)
- [Licenskæde og delegering](/da/docs/license-chain)
