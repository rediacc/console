---
title: "Efterforskningsdata: opdagelse"
description: "Sådan markerer efterforskningsdata unormal trafik, skifter et repository til fuld registrering og advarer ejere og administratorer."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: da
sourceHash: "1863590d94209bbb"
---

# Efterforskningsdata: opdagelse

Registrering alene viser først, hvad der er sket, når nogen kigger efter. Opdagelsen gennemgår posterne, efterhånden som de kommer ind, så et repository, der begynder at flytte data ud, markeres, mens det sker. Hvert repository sammenlignes med sin egen historik, aldrig med en fast grænse for alle. På de konti, som Rediacc hoster, er opdagelsen planlagt og ikke tilgængelig endnu.

## Udløseren ved pludselige stigninger

På alle registreringsniveauer overvåger en udløser de udgående bytes pr. minut. Når ét minut stiger til mere end ti gange repositoryets eget glidende gennemsnit og over 50 MiB, skifter repositoryet til registreringsniveauet `full` i 24 timer. Udløseren kræver først 24 timers observation. Et minut, der udløser, indgår ikke i gennemsnittet, så én dataudtrækning ikke kan hæve det normalniveau, der skal afsløre den næste.

Udløseren kører på maskinen, så den reagerer med det samme, også offline.

## Detektorer på serveren

Kontoserveren kører sine egne detektorer på de indkommende poster, så opdagelsen virker, selv om en maskine er kompromitteret. Ingen sprogmodel læser enkelte poster.

| Detektor | Leder efter |
|---|---|
| Normalniveau pr. time i ugen | Bytes, forbindelser, destinationer, DNS-navne og processer uden for repositoryets sædvanlige rytme i den time |
| Nye dataflows | Et dataflow, der ikke ligner de flows, der er set før |
| Afvigende portioner | En portion af dataflows, der scorer som afvigende, med de egenskaber, der gav scoren |
| Set første gang | En proces, der åbner en følsom fil, den ikke har åbnet før |

Hvert fund viser de grunde, der førte til det, og forklaringen bygges ud fra de grunde.

## Advarsler

Et fund bliver til en notifikation i portalen og en e-mail til ejere, administratorer og sikkerhedskontakten. Et fund på en offline maskine skifter repositoryet på den maskine til `full` og leveres, når forbindelsen vender tilbage, med det oprindelige tidspunkt for opdagelsen.

## Opdateringer af detektorerne

Detektorparametre leveres som signerede pakker, og en usigneret eller ældre pakke afvises. Installationer uden netadgang får den samme signerede pakke med `rdc server bundle`, medmindre `--no-models` angives.

## Næste trin

1. Åbn en undersøgelse af repositoryet for at se de markerede dataflows på tidslinjen.
2. Erklær en hændelse for at fastfryse beviserne ([Hændelseshåndtering](/da/docs/incident-response)).

## Relateret

- [Efterforskningsdata](/da/docs/forensics)
- [Hændelseshåndtering](/da/docs/incident-response)
