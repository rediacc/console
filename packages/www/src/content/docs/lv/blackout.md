---
title: Banku darbības nepārtrauktība elektroapgādes pārtraukuma laikā
description: Uzturiet banku darbību elektroapgādes pārtraukumos ar starpkontinentālu datu spoguļošanu.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: lv
sourceHash: "deb68d9e91d5ad5a"
---

> **Kad nodziest gaisma, jūsu uzņēmums turpina darboties.**

**Piezīme:** Šis ir **lietojuma piemērs**, kas parāda, kā Rediacc var atrisināt šo problēmu. Rediacc ir jaunuzņēmums, un šie scenāriji ir iespējami lietojumi, nevis īstenoti klientu projekti.

**Krīzes scenārijs:** 2025. gada 28. aprīlī plašs elektroapgādes pārtraukums skāra Spāniju un Portugāli pēc tam, kad Spānijas tīklā strauji pieauga spriegums. Strāvas pārtraukums apturēja kritisko IT infrastruktūru, un lielas bankas un tehnoloģiju uzņēmumi zaudēja piekļuvi savām sistēmām.

## Problēma

Ibērijas elektrotīklā notika katastrofāla kļūmju ķēde:

* **Spriegums tīklā pieauga** strauji un nekontrolēti
* Elektrostacijas, lielākoties Spānijā, **atslēdzās cita pēc citas**
* Spānija un Portugāle tika **elektriski izolētas** no Eiropas tīkla

**Ietekme uz uzņēmumiem:**
* Datu centriem visā Spānijā **uzreiz pazuda strāva**
* Vairākās vietās rezerves ģeneratori neieslēdzās vadības sistēmu kļūmju dēļ
* Banku sistēmas atslēdzās, un darījumi visā valstī nebija iespējami

**IT infrastruktūras grūtības:**
* **Vietējās rezerves sistēmas** nepalīdzēja, jo atradās tajā pašā skartajā reģionā
* **Avārijas atjaunošanas procedūras** paredzēja piekļuvi fiziskajiem serveriem uz vietas
* **Darbības nepārtrauktības plāni** neparedzēja visas valsts elektroapgādes pārtraukumu, kas ilgst vairāk nekā 4 stundas

## Krīzes sekas

IT pakalpojumu pārtraukuma sekas:
* **Finanšu darījumi kavējās** visā valstī
* Kritiski uzņēmumu dati stundām nebija pieejami
* Lielas e-komercijas platformas pilnībā pārstāja darboties
* Klientu apkalpošanas sistēmas nedarbojās vairākās nozarēs

## Rediacc risinājums

Šādi banka varētu sagatavoties ar otru vietni citā kontinentā:

![Banku darbības nepārtrauktība elektroapgādes pārtraukuma laikā](/img/blackout-continuity.svg)

### 1. **Starpkontinentāla datu spoguļošana**
* Banku pamatsistēmas datubāzu kopijas **pēc grafika** nonāk datu centros Amerikas Savienotajās Valstīs
* Katra kopija ir tik veca, cik pēdējā tās izpilde. Vēlāku izmaiņu tajā nav

### 2. **Raita darbības pārcelšana**
* Kad Spānijas serveri zaudē strāvu, komanda **palaiž kopijas** ASV serveros un novirza uz tiem domēnu
* Klienti redz pārtraukumu, līdz kopijas darbojas un domēns ir pārslēgts

### 3. **Pakalpojumu turpināšana attālināti**
* Zvanu centri neskartās valstīs varētu piekļūt replicētajām sistēmām un turpināt apkalpot klientus
* Mobilās bankas lietotnes turpinātu darboties, pieslēdzoties alternatīvajiem datu centriem

## Iespējamais rezultāts

**Darbības nepārtrauktība:**
* Banka ar kopiju citā reģionā var atkal apkalpot klientus, kamēr vietējā elektroapgāde vēl nav atjaunota

**Pakalpojumu nepārtrauktība:**
* Tā varētu turpināt apstrādāt darījumus, bet iestādes bez otra reģiona to nevarētu

**Finanšu aizsardzība:**
* Tā izvairītos no neizdevušos darījumu zaudējumiem, kas uzkrājas par katru stundu, kurā maksājumu sistēma nedarbojas
* Pēc pēdējās kopijas veiktās izmaiņas paliek Spānijas serveros, līdz atjaunojas elektroapgāde
