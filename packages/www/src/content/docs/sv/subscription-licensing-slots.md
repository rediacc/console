---
title: Maskiner och kluster
description: Hur många maskiner en licens täcker, varför en ny maskin är gratis de första 7 dagarna, vad som händer över gränsen och hur kluster räknas.
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: sv
sourceHash: "fe45ab4fe73577b3"
---

# Maskiner och kluster

En licens täcker upp till 5 maskiner som kör kundens appar, alla samtidigt. En ny maskin är gratis de första 7 dagarna, så ett kort test, en flytt eller ett byte till en annan maskin kräver ingen extra licens. Antalet licenser per plan står på [prissidan](/sv/pricing).

## Så räknas en maskin

- En maskin räknas från och med åttonde dagen efter sin första applicens, så länge en app på den har en licens vars förnyelsedatum inte har passerat.
- Så många nya maskiner som planen täcker är möjliga på en gång, och aldrig fler än 100 om inte beställningen anger något annat. Nytt arbete på ytterligare en nekas, och ingenting skapas. Att återställa kundens egna data fungerar ändå där. Har du en äldre `rdc` uppdaterar du den först.
- En maskin räknas efter sin hårdvaru- och systemidentitet. En maskin som flyttas till ny hårdvara räknas som samma maskin om dess licens uppdateras inom 40 dagar från att den utfärdades, eller inom 72 timmar på en gratisplan där ingen betalning någonsin har gjorts. Ett ominstallerat system är en ny maskin.
- En maskin som bara lagrar en skickad kopia, som aldrig startas, räknas inte.

| Plan | Maskiner som täcks | Nya maskiner på en gång |
|---|---|---|
| Gratiskonto | 2 | 2 |
| Professional, gratis för dem som uppfyller villkoren | 3 (1 tills godkännandet är klart) | 3 (1) |
| Professional | 5 per licens | samma antal |
| Business | 5 per licens | samma antal, högst 100 |
| Enterprise | 5 per licens, eller beställningens antal | 100, eller beställningens antal |

## Ta bort en maskin

Ta bort en maskin som inte längre används, så blir dess plats ledig direkt. Allt på den fortsätter att köras: appar, licensförnyelser, säkerhetskopieringar och återställning av kundens egna data. Bara nytt arbete väntar där i 7 dagar. Om maskinen fortfarande används efter 7 dagar kommer den tillbaka av sig själv och räknas igen. En maskin som är avstängd förblir borttagen. En ägare eller administratör kan ta bort vilken maskin som helst och ångra det inom 24 timmar. Under maskinens första 7 dagar kan även den som lade till den ta bort den, och ångra det på samma sätt.

## Över gränsen

Med fler maskiner än planen täcker stannar inget som körs, och ingen extra kostnad tillkommer.

| När | Vad som väntar | Vad som fortsätter |
|---|---|---|
| Från den dag en maskin räknas och planen är full | Nytt arbete på de extra maskinerna: skapa, kopiera, flytta in, teståterställa | Appar som körs, omstarter, förnyelser, säkerhetskopieringar |
| Efter 30 dagar | Samma arbete på alla maskiner | Detsamma, och att flytta en app till en maskin som täcks |
| Återställning av kundens egna data | Väntar aldrig. Har du en äldre `rdc` uppdaterar du den först | Fungerar på alla maskiner, även på en som har tagits bort |
| Tillbaka inom planen, efter att en maskin har tagits bort eller en licens lagts till | Ingenting | Allt, direkt |

De extra maskinerna är de som lades till sist, om inte en ägare eller administratör väljer andra. Ägaren får ett mejl på dag 5 för en ny maskin som kommer att bli extra, den dag planen överskrids samt 7 och 23 dagar senare. De tre sista anger de extra maskinerna och från vilken dag nytt arbete väntar på alla maskiner. Den perioden börjar med mejlet om att planen har överskridits. Om antalet verkar fel svarar du på mejlet eller skriver till [supporten](/sv/contact): en person kontrollerar det. Tills du får svar väntar inget arbete på grund av antalet, och de 30 dagarna pausas.

## Utfärdade repositorylicenser per månad

Portalens användningssida och `rdc plan status -m <machine>` visar antalet för den aktuella kalendermånaden (UTC). En app räknas en gång per maskin och månad. Ytterligare en licens för den där, till exempel från `rdc plan refresh`, räknas inte. Maskinens egna förnyelser och misslyckade försök räknas inte heller.

## Kluster

Kluster ingår i ett Enterprise-avtal, från en certifierad lokal partner eller direkt från Rediacc. Det går inte att välja på egen hand i portalen.

1. **En nod är en maskin.** Själva klustret räknas inte, men varje nod som kör appar gör det.
2. **Att bygga är gratis.** Att skapa klustret, ansluta noder och sätta upp kontrollplanet kräver ingen licens. En nod räknas när en app placeras på den, och dess första 7 dagar är gratis, precis som för vilken maskin som helst.
3. **En klusterfork på befintliga noder** lägger inte till någon maskin. Varje repository i det forkade klustret får en egen licens vid första användningen.
4. **Att skala ned ett kluster** eller förstöra det frigör nodernas platser.
5. **Tillväxt stoppar ingenting.** Ett kluster med fler noder än planen täcker fortsätter att köras. Nytt arbete väntar enligt beskrivningen under [Över gränsen](#over-the-limit).

Antalet maskiner för kluster avtalas i beställningen. Se [Kontakta oss](/sv/contact) för att påbörja den dialogen.

## Relaterat

- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
- [Förnyelse av licenser på maskiner](/sv/docs/subscription-licensing-renewal)
