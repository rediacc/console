---
title: "Jaunināšana bez riska"
description: "Pārbaudiet datubāzes jaunināšanu bez riska ar tūlītējiem atzarojumiem, plānotām rezerves kopijām un paaugstināšanu."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: lv
sourceHash: "723b6fe2c2aba9e6"
---

> **Pārbaudiet visu. Neriskējiet ne ar ko. Jauniniet ar pārliecību.**

Īsa piezīme: Rediacc vēl nav klientu, kas to izmanto produkcijas vidē. Šis ir lietojuma piemērs, kas parāda, kā arhitektūra praksē risina šo scenāriju, nevis reālas ieviešanas izpēte. Šādam apjomam vajag Enterprise pasūtījumu, kas to atļauj: bez tāda lietotnē var būt līdz 1 TB.

**Krīzes scenārijs:** datubāzes jaunināšanas laikā radās **negaidīta kļūda**, kas neļāva ne atgriezties pie vecās versijas, ne pāriet uz jauno. Klienti nevarēja piekļūt sistēmām, un vairāk nekā 5000 darbinieku nevarēja strādāt. Vienīgā izeja bija pilna sistēmas atjaunošana, kas prasīja no inženieriem daudzas darba stundas, kamēr uzņēmums nevarēja strādāt.

## Problēma

Mehmets pārvalda produkcijas vides datubāzes, kuras viņa komanda nevar atļauties apturēt. Šodien viņš jaunina **100 TB PostgreSQL datubāzi no 13. versijas uz 14.** Viņa plāns:

1. **Izveidot rezerves kopiju** → tomēr datu apjoma dēļ tas aizņem **vairākas dienas**
2. **Veikt jaunināšanu nedēļas nogalē** → nodaļas ir brīdinātas par pārtraukumu **sestdien no 01:00 līdz 05:00**

## Krīzes sekas

* Jaunināšanas laikā rodas **negaidīta kļūda**
* Datubāze **nevar ne atgriezties pie vecās versijas, ne pāriet uz jauno**
* Pat ārējās atbalsta komandas nevar atrisināt problēmu

**Ietekme:**
* Klienti **nevar piekļūt maksājumu un pasūtījumu sistēmām**
* Organizācijas darbinieki (**vairāk nekā 5000 cilvēku**) nevar strādāt
* Sākas **reputācijas zaudēšana** un pieaug sūdzību skaits

**Pagaidu risinājums:**
* Pēdējo rezerves kopiju ielādē **jaunā serverī** → **aparatūras izmaksas dubultojas**
* Ceturtdienas un piektdienas dati ir **tikai strādājošajā vidē**, tāpēc dati tiek zaudēti
* Rodas **divas datubāzes ar atšķirīgām versijām** → pieaug neatbilstības

## Rediacc risinājums

Lūk, kas mainās ar Rediacc:

![Jaunināšana bez riska](/img/risk-free-upgrades.svg)

### 1. **Tūlītēja klonēšana**
* **100 TB datubāzes klonu izveido dažās sekundēs**
* Jaunināšanas testus veic, **neietekmējot strādājošo sistēmu**

### 2. **Plānotas rezerves kopijas**
* Ikstundas [rezerves kopēšanas stratēģija](/lv/docs/backup-restore-schedules) patur atjaunošanas punktu par katru stundu, un katra izpilde augšupielādē tikai mainītās šūnas
* Neveiksmīgu mēģinājuma soli atkārto jaunā atzarojumā; rezerves kopijas ir strādājošās sistēmas atjaunošanas punkti, nevis ieraksts par to, kurš solis neizdevās

### 3. **Paaugstināšana**
* Ja jaunināšana atzarojumā neizdodas, **strādājošā vide netiek ietekmēta**
* Ja tā izdodas, `rdc repo promote` ieliek atzarojuma datus zem strādājošā repozitorija identitātes un patur vecos datus kā rezerves atzarojumu, tāpēc šī atzarojuma paaugstināšana atgriež iepriekšējo stāvokli
* Paaugstināšana uz apmaiņas laiku aptur abus repozitorijus, un dati, ko strādājošā sistēma ierakstījusi pēc atzarošanas, paaugstinātajos datos nav, ja vien jaunināšanu neatkārto strādājošajā repozitorijā vai vispirms neiesaldē rakstīšanu (`rdc repo freeze`)

## Rezultāts

**Laika un izmaksu ietaupījums:**
* Pilna kopija mēģinājumam prasīja **sekundes, nevis vairāku dienu rezerves kopēšanu**; pirmā 100 TB rezerves kopija joprojām aizņem tik ilgi, cik augšupielāde

**Jaunināšana bez riska:**
* Kļūdas vispirms atrada atzarojumā, **pirms strādājošā sistēma tika aiztikta**

**Īss, plānots pārtraukums:**
* Vienīgais pārtraukums ir paaugstināšanas apturēšana un apmaiņa, nevis pārtraukums visas nedēļas nogales garumā
