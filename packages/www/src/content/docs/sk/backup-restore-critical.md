---
title: "Zálohy kritickej úrovne"
description: "Určite cieľ ochrany pre repozitár, ktorý smie stratiť minúty, nie celý deň, pozastavte zápisy aplikácie pomocou hooku a nalaďte veľkosť bunky."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: sk
sourceHash: "ee55e3ed023ec27a"
---

# Zálohy kritickej úrovne

Repozitár, ktorý smie stratiť minúty, nie celý deň, má určený cieľ ochrany. Snímky sa potom vytvárajú v krátkych intervaloch, nahrávajú sa iba zmenené bunky a účet cieľ sleduje.

## Určenie cieľa

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Pomocou `rdc backup churn` zmerajte, ako veľmi sa repozitár mení. Výsledok obsahuje prognózu a odporúčanie veľkosti bunky.
2. Cieľ určite pre jeden repozitár pomocou `--repo-rpo <repo>=<duration>`, alebo pre všetky repozitáre, na ktoré sa vzťahuje stratégia, pomocou `--rpo <duration>` (najmenej `5m`, hodnota `none` ho zruší).
3. Prečítajte si odhad mesačných nákladov, ktorý príkaz vypíše. Repozitár bez merania sa odmietne, kým nespustíte `churn` alebo nezadáte `--no-estimate`. `--dry-run` ukáže zmenu bez jej zápisu.

Cieľom je okno straty: čas medzi poslednou zmenou, ktorú dokáže obnovenie vrátiť, a poruchou, vrátane času nahrávania. Beh, ktorý skončí neskôr, než určuje cieľ, sa počíta ako nesplnenie, aj keď sa snímka podarí. `rdc machine health` zobrazí dosiahnutú hodnotu vedľa cieľa.

Nezmenený repozitár namiesto novej snímky zaznamená beh `unchanged`. Každý beh má termín, takže zaseknutý beh sa ukončí a počíta sa ako nesplnenie. Repozitáre jedného stroja zdieľajú jediný slot na beh.

## Upozornenia na nesplnený cieľ

Prúd s cieľom posiela vlastné upozornenie, keď mešká jeho ďalší beh alebo keď posledné tri behy cieľ nesplnili, najviac raz za 6 hodín pre jeden prúd. Upozornenie uvádza cieľ, dosiahnutú hodnotu a dôvod. Kontrola beží každú hodinu, takže upozornenie môže za nesplnením zaostávať až o hodinu. Prúd bez cieľa zostáva v dennom súhrne.

## Hook pred zálohou

Repozitár môže počas zmrazenia pozastaviť zápisy aplikácie pomocou dvoch voliteľných funkcií v súbore Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Pri horúcom behu sa spustí `backup_prepare`, súborový systém sa zmrazí a potom sa vždy spustí `backup_finish`, aj keď príprava zlyhala. Nahrávanie sa začne až po návrate z `backup_finish`, takže počas nahrávania nie je aplikácia nikdy pozastavená. Každá funkcia má predvolený časový limit 30 sekúnd (najviac 300) a po jeho prekročení sa ukončí. Snímka, pri ktorej sa použil hook, sa zaznamená ako `app-quiesced` a snímka bez neho ako `crash-consistent`. Studený beh hook nikdy nepoužíva.

Hook je kód repozitára a beží bez prihlasovacích údajov na zálohovanie. Hook, ktorý zlyhá alebo prekročí časový limit, sa zaznamená a nahlási. Ak prekročí časový limit dokončenie, upozornenie sa odošle okamžite, pretože zápisy aplikácie môžu byť stále pozastavené.

## Veľkosť bunky

Predvolená bunka má 4 MiB. Repozitár s drobnými rozptýlenými zápismi, napríklad poštové úložisko, nahrá pri 1 MiB oveľa menej bajtov, zatiaľ čo veľkým súvislým zápisom menšia bunka nič neprinesie. `rdc backup churn` odporučí veľkosť a `--repo-cell-size mail=1M` ju použije v `strategy set`.

Zmena veľkosti bunky repozitár nanovo naplní: všetky bunky sa nahrajú znova, účtujú sa ako aktívne, kým uchovávanie nezmaže starú reťaz, a forky na starej mriežke prestanú deduplikovať. Plánovaný beh mriežku sám nikdy nemení. Veľkosť, pri ktorej by sa obraz rozdelil na viac než 262 144 buniek, sa odmietne.

## Súvisiace

- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention)
- [Plánované zálohy](/sk/docs/backup-restore-schedules)
- [Overenie a oprava záloh](/sk/docs/backup-restore-verify)
