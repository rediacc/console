---
title: "Väljalaskekanalid"
description: "Kuidas Edge ja Stable erinevad ning millist kanalit käitada."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: et
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc tarnib CLI uuendusi kahe kanali kaudu, **Stable** ja **Edge**. Mõlemad ühenduvad sama tootega, seega on konto, selle pakett ja piirangud mõlemal identsed. Kanalid erinevad ainult selles, kui ruttu väljalase paigalduseni jõuab.

## Kanalite võrdlus

| | Stable | Edge |
|---|---|---|
| **Juurutuse takt** | Pärast 7-päevast läbimist Edge'is | Iga liitmine harusse main |
| **Sobib** | Tootmisele ja tasulistele töökoormustele | Varajaseks ligipääsuks ja hindamiseks |
| **Kompromiss** | Uusimad funktsioonid saabuvad kuni 7 päeva hiljem | Uuem, vähem testitud kood |
| **Paketid, piirangud, konto ja andmed** | Samad | Samad |

Edge on vaikimisi: paigaldusskriptid ja `rdc update` kasutavad seda, kui kanalit pole valitud ega konfiguratsiooni salvestatud. Tootmine ja tasulised töökoormused valivad Stable'i. Kriitilisi kiirparandusi saab Stable'ile välja anda ootamata läbimist.

## Kuidas edendamine töötab

1. Iga liitmine harusse main antakse kohe välja Edge'ile.
2. Pärast 7 päeva Edge'is edendatakse väljalase Stable'ile.
3. Kriitiline kiirparandus võib minna korraga mõlemale kanalile.

Stable jääb seega Edge'ist maksimaalselt 7 päeva maha ja läbimine püüab regressioonid enne, kui need selleni jõuavad.

## Üks toode, kaks kanalit

Konto asub oma andmeregioonis (`eu.rediacc.cloud`, `us.rediacc.cloud` või `asia.rediacc.cloud`), olenemata sellest, milline kanal töötab. Kanalite vahetamine ei puuduta kunagi kontot, selle andmeid ega tellimust. Vaata [Andmeregioonid](/et/docs/data-regions).

## Kanali vahetamine

CLI kasutab paigaldamisel valitud kanalit. Paigaldusekäsud, paketihalduri seadistus ja Dockeri sildid kanali kohta on lehel [Installimine](/et/docs/installation). Paigaldatud CLI vahetamiseks:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versioonipoliitika

Juurutuse juuradministraator seab vanimad kliendiversioonid, mida teenus aktsepteerib, aadressil **/account/admin/version-policy**, nii et väljalaske saab kõrvaldada ootamata, kuni iga paigaldus uueneb. Igal kliendi tüübil (CLI, töölaud ja veeb) on oma rida.

1. **Lisa** koos kliendi tüübi nimega, sildi **Lisa poliitika:** kõrval, avab uue rea kliendi tüübile, millel seda pole.
2. **Edit** seab **Min Version**, millest madalama kliendi teenus tagasi lükkab, ja **Warn Version**, millest madalamal kliendile öeldakse uuendada.
3. **Salvesta** või uues reas **Lisa** salvestab muudatuse koos ajaga ja administraatoriga, kes selle tegi.

## Seotud

- [Installimine](/et/docs/installation)
- [Andmeregioonid](/et/docs/data-regions)
