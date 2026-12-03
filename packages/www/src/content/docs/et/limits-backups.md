---
title: Varukoopiate piirangud ja kvoot
description: Rediacci varukoopiate samaaegsuse, säilituse ja salvestuskvoodi piirangud.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: et
sourceHash: "3e97bdee827dc681"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Varukoopiate piirangud ja kvoot

Varukoopiaid piiravad samaaegsusreeglid, säilituspoliitika ja tellimuse salvestuskvoot.

## Piirangud

| Piirang | Väärtus |
|---|---|
| Hetktõmmiseid hoidla kohta | Piirangut pole peale salvestuskvoodi. Iga hetktõmmis taastub iseseisvalt |
| Ühe hoidla samaaegsed hetktõmmised | 1. Teine käivitus jäetakse vahele, mitte ei panda järjekorda. Käivita see hiljem uuesti |
| Samaaegsed külmad hetktõmmised | 1 andmehoidla kohta. Teine `renet backup snapshot --cold` lükatakse kohe tagasi ega peata midagi |
| Varukoopia sagedus | Minimaalset intervalli pole. Piira üleslaadimiskiirust käsuga `rdc backup strategy set <name> --bwlimit "6M"` |
| Masinatevaheline varukoopia | Toetatud. Sihtmärk vajab piisavalt andmehoidla ruumi |

## Säilitus

Deklareeri säilitus käsuga `rdc backup retention set` ja lippudega `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` või `--keep-within`. Säilitust jõustatakse serveripoolselt. Poliitikat saab eelvaadata käsuga `rdc backup retention preview`. `rdc backup retention clear` eemaldab poliitika ja siis säilitatakse kõik hetktõmmised. Igal plaanil on nende väärtuste jaoks oma ülempiir.

## Salvestuskvoot

Hetktõmmised lähevad hostitud tükksalvestusse, mida mõõdetakse tellimuse kohta **füüsiliste unikaalsete salvestatud baitidena**: see, mis alles jääb pärast dedubleerimist. Andmeid jagavad hetktõmmised ja ühe hargnemisperekonna hoidlad loevad need andmed kokku ühe korra. Plaani kvoot on [hinnalehel](/et/pricing). Tellimusel võib olla oma ülekirjutus, seega kontrolli tegelikku arvu:

```bash
rdc backup usage
```

Registreeritud (tasuta) kontodel hostitud salvestust pole ja need varundavad oma S3-hoidlasse.

Kvooti kontrollitakse enne andmete liikumist. Hetktõmmis, mis seda ületaks, lükatakse tagasi, kui masin üleslaadimist küsib. Täpselt kvoodile jõudmine on lubatud ja üks bait üle lükatakse tagasi. Pooleli olevad üleslaadimised loetakse kasutatuks. Kvoodi ületamine ei kustuta kunagi midagi: uued üleslaadimised peatuvad ja olemasolevad hetktõmmised jäävad.

## Kui tellimus aegub

Varukoopia salvestus muutub kirjutuskaitstuks. Olemasolevad hetktõmmised jäävad loetavaks ja uusi ei laadita üles. Andmeid hoitakse **60 päeva** pärast aegumist ning seejärel eemaldatakse need ühe pühkimisega. Organisatsiooni lahtine tagasimakse peatab pühkimise.

Masinatevahelised koopiad, mis tehakse käsuga `rdc repo push`, seda kvooti ei kasuta. Need maanduvad sihtandmehoidlas ja nende piiriks on selle vaba ruum.

## Seotud

- [Varukoopia sihtkohad](/et/docs/backup-destinations)
- [Varukoopia taastamine](/et/docs/backup-restore)
- [Piirangud ja kvoodid](/et/docs/limits)
