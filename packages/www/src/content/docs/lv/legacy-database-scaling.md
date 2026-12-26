---
title: Novecojušu datubāzu mērogošana
description: "Mērogojiet novecojušas datubāzes bez migrācijas, regulāri kopējot datus uz citiem serveriem un sadalot lasīšanas vaicājumus."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: lv
sourceHash: "2655892f756dd63a"
---

> **Jūsu novecojusī datubāze jūs bremzē. Atbrīvojieties, to nesalaužot.**

**Piezīme:** Šis ir **lietojuma piemērs**, kas parāda, kā Rediacc var atrisināt šo problēmu. Rediacc ir jaunuzņēmums, un šie scenāriji ir iespējami lietojumi, nevis īstenoti klientu projekti.

**Krīzes scenārijs:** Lai gan serverus ar Kubernetes mērogoja 10 reizes, veiktspēja uzlabojās tikai 2 reizes. Klienti sūdzējās par lēniem vaicājumiem, izmaksas auga bez apmierinoša rezultāta, un reputācija bija apdraudēta.

## Problēma

Organizācijas pakalpojumi mākoņvidē **tik tikko spēja atbildēt**. Kā risinājumu programmatūras komanda:
* Veica **horizontālo mērogošanu ar Kubernetes** un **palielināja serveru skaitu 10 reizes**
* Veiktspēja uzlabojās **tikai 2 reizes**

**Vājā posma noteikšana:**
* Noskaidrojās, ka problēmas avots ir **novecojusi datubāze, ko nevar mērogot**
* Datubāze nevarēja darboties sadalīti kā mūsdienu arhitektūrās

**Dilemma:**
* Pāreja uz mūsdienīgu datubāzi **varētu ilgt gadus** → Būtu jāpārraksta kods, jāmigrē dati un jāveic testēšana
* Izmaksu un laika zudumi nebija pieņemami

## Krīzes sekas

* Klienti sūdzas par **lēniem vaicājumiem**
* Serveru izmaksas aug, bet **veiktspēja nav apmierinoša**
* Konkurences tirgū pieaug **reputācijas zaudēšanas** risks

## Rediacc risinājums

Sistēmu inženieris Yüksel izmanto Rediacc rezerves kopēšanu starp ierīcēm:

![Novecojušas datubāzes mērogošana](/img/legacy-scaling.svg)

### 1. **Regulāras datu kopijas**
* Novecojušās datubāzes izmaiņas tika pārnestas uz citiem serveriem **ik pēc 10-15 minūtēm**
* Tiek pārsūtīti **tikai mainītie dati**, nevis visa datubāze

### 2. **Vaicājumu sadale**
* Lasīšanas vaicājumus **sadalīja pa vairākām ierīcēm**. Klasterī tos sadala Rediacc. Atsevišķos serveros lietotnei tie turp jānosūta pašai
* Rakstīšanas darbības palika **galvenajā datubāzē**, lai saglabātu saskaņotību

### 3. **Mērogošana ar nelielām izmaksām**
* Novecojušajai datubāzei pievienoja papildu serverus, **to nemainot**
* Jaunu aparatūru nevajadzēja iegādāties → Izmaksu optimizēšanai **mākoņserverus īrēja pa stundām**

## Rezultāts

**Veiktspējas pieaugums:**
* Lasīšanas vaicājumi ir sadalīti pa vairākiem serveriem, tāpēc galvenajai datubāzei jāatbild uz mazāk vaicājumiem
* Vajadzības gadījumā var pievienot vēl serverus lasīšanas vaicājumiem

**Izmaksu kontrole:**
* Novecojušo sistēmu nevajadzēja pārrakstīt → **Finanšu resursi tika saglabāti**

**Laika ieguvums:**
* Nav vajadzīga ne pārrakstīšana, ne pāreja uz citu datubāzi
* Kopijas ir līdz 15 minūtēm vecas. Tās der pārskatiem un meklēšanai, bet ne vaicājumiem, kuriem vajadzīgi jaunākie dati
