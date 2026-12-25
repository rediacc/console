---
title: Atgriešanās laikā un atkopšana
description: "Atgūstiet pirms vairākām nedēļām dzēstus datus no repozitorija momentuzņēmumiem, pat ja parastajās rezerves kopijās to vairs nav."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: lv
sourceHash: "e627d20115d988d3"
---

> **Kad citi datus zaudē uz visiem laikiem, jūs varat atgriezties laikā.**

**Piezīme:** šis ir **lietojuma piemērs**, kas parāda, kā Rediacc risina šāda veida problēmu. Rediacc ir jaunuzņēmums. Šie ir reālistiski scenāriji, kuriem produkts ir veidots, nevis īstenoti klientu projekti.

**Krīzes scenārijs:** jauns darbinieks pirms 3 nedēļām **nejauši izdzēsa** kritiskas rindas no jūsu produkcijas vides datubāzes. Jūsu rezerves kopiju sistēma glabā vēsturi tikai 2 nedēļas. Parastā uzstādījumā šie dati ir zuduši.

## Problēma

Mehmets pārvalda datubāzi lielā e-komercijas platformā. Kādu rītu klienti sāk sūdzēties, ka iepriekšējo pasūtījumu ieraksti **vairs nav redzami**. Viņš sāk izmeklēt. Jauns inženieris pirms 3 nedēļām bija **nejauši izdzēsis** kritiskas rindas no produkcijas vides datubāzes, **pieslēdzoties produkcijas vides datubāzei, nevis testa videi**. Klasiska kļūda. Katrs datubāzu administrators to ir pats pieļāvis vai redzējis, kā to pieļauj jauns darbinieks.

**Esošā rezerves kopiju sistēma:**
* Pilnas rezerves kopijas tiek veidotas reizi nedēļā
* **Inkrementālās kopijas** tiek ierakstītas katru dienu

**Dilemma:** dzēšana notika **pirms vecākās vēl saglabātās rezerves kopijas**, tāpēc zaudēto datu nav nevienā kopijas failā. Ikdienas kopijās ir **tikai pēdējo 2 nedēļu izmaiņas**, tāpēc **izdzēstās rindas atgūt nevar**.

## Krīzes sekas

Zaudēto datu dēļ:
* Uzņēmums **nevar apstrādāt** klientu **naudas atmaksas pieprasījumus**
* Maksājumu sistēmā rodas nesakritības
* Sūdzības strauji izplatās sociālajos tīklos

**Rezultāts:**
* Klientu atbalsta komanda ir zem **milzīga spiediena**
* Organizācijas reputācija **strauji cieš**
* Manuāla datu atgūšana atdod **tikai daļu datu**

**Papildu izaicinājums:**
* Lai samazinātu krātuves izmaksas, organizācija glabā **tikai pēdējo 2 nedēļu rezerves kopijas**
* Izdzēsto datu **nesenajās kopijās** nav

## Rediacc risinājums

Lūk, kādu laika mašīnas uzstādījumu Mehmets izveido ar Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Momentuzņēmumi**
* Rezerves kopēšanas stratēģija katru stundu izveido repozitorija momentuzņēmumu, un glabāšanas politika momentuzņēmumus patur ilgāk par 3 nedēļām
* Šie momentuzņēmumi aptver arī brīžus tieši pirms datu dzēšanas

### 2. **Atgriešanās laikā**
* Mehmets ar `rdc backup restore --at` izvēlas brīdi tieši pirms dzēšanas
* Pirms 3 nedēļām uzņemtais momentuzņēmums tiek atjaunots ar jaunu nosaukumu blakus produkcijas vides datubāzei. Cik ilgi tas aizņem, ir atkarīgs no tā lieluma

### 3. **Pilnīga atgūšana**
* Atjaunotajā kopijā dzēstās rindas vēl ir. Mehmets tās iekopē atpakaļ produkcijas vides datubāzē
* Atjaunošana neatgriež Rediacc saglabātos noslēpumus. Kopijai vajadzīgos Mehmets iestata no jauna ar `rdc repo secret set`

## Rezultāts

* Izdzēstās rindas ir **atpakaļ produkcijas vides datubāzē**
* Produkcijas vides datubāze atjaunošanas laikā **turpināja darboties**
* Katrs stundas momentuzņēmums glabāja **tikai mainītos datus**
