---
title: "Dinamiska resursu mērogošana"
description: "Veidojiet mākoņa arhitektūru ar neierobežotu elastību MI apmācībai un mainīgām slodzēm."
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: lv
sourceHash: "ba3896538af7b133"
---

> **Vai jūsu mākoņa arhitektūra ir neelastīga? Veidojiet ar neierobežotu elastību.**

**Piezīme:** Šis ir **lietojuma piemērs**, kas parāda, kā Rediacc var atrisināt šo problēmu. Rediacc ir jaunuzņēmums, un šie scenāriji ir iespējami lietojumi, nevis īstenoti klientu projekti.

**Krīzes scenārijs:** MI apmācības laiks **pagarinājās 2-3 reizes**, un projekti kavējās. Inženieri, gaidot resursus, būtiski zaudēja produktivitāti, un tas apdraudēja organizācijas konkurences priekšrocību.

## Problēma

Organizācijas programmatūras inženieriem ir veiktspējas problēmas ar **lokālajiem** serveriem, ko izmanto **MI modeļu apmācībai**:
* **Darba laikā** (08:00-17:00) serveru pieprasījumi sasniedz 99 % jaudas
* Apmācībai vajag lielu skaitļošanas jaudu, un aparatūras tai **nepietiek**

**Risinājuma meklējumi:**
* Serveru modernizācijas izmaksas **neuzskata par atbilstošām**, jo tos izmanto **6-7 stundas dienā**
* Lai gan apsver pāreju uz mākoni, šķēršļi ir **datu pārsūtīšanas izmaksas** un **sinhronizācijas grūtības**

## Krīzes sekas

* MI apmācības laiks **pagarinās 2-3 reizes**, projekti kavējas
* Inženieri, gaidot resursus, **zaudē produktivitāti**
* Organizācijai draud **pakāpeniska konkurences priekšrocības zaudēšana**

## Rediacc risinājums

Sistēmu inženieris Yüksel ar Rediacc izveido **hibrīdmodeli**:

![Hibrīdā mākoņa mērogošana](/img/hybrid-cloud-scaling.svg)

### 1. **Tūlītēja pārcelšana uz mākoni**
* Darba laikā lokālos pakalpojumus klonē uz mākoni **ar visiem datiem un konfigurācijām**

### 2. **Dinamiska mērogošana**
* Serverus mākoņa vidē īrē **tik daudz, cik vajag MI apmācībai**
* Skaitļošanas jauda pieaug līdz ar īrēto serveru skaitu

### 3. **Nakts sinhronizācija**
* Darba dienas beigās komanda **ielādē mākoņa kopiju atpakaļ** lokālajā vidē
* Inženieri, kas strādā naktī, turpina darbu ar **aktuāliem datiem**

## Rezultāts

**Izmaksu priekšrocība:**
* Mākoņa serverus īrē **pa stundām** un tikai tad, kad tie vajadzīgi
* Vajadzība modernizēt lokālos serverus **zuda**

**Veiktspējas pieaugums:**
* Apmācība darbojas īrētos serveros un vairs negaida lokālos
* Inženieri darba laikā vairs negaida brīvu serveri

**Elastīgs darbs:**
* Ielādētā kopija aizstāj lokālo, tāpēc darbs vienā brīdī notiek **vienā pusē**
* Nakts maiņa strādā ar **pēdējās ielādes stāvokli**
