---
title: "Sikkerhedskopiering på kritisk niveau"
description: "Angiv et beskyttelsesmål for et repository, der kun må miste minutter og ikke en hel dag, sæt applikationen i ro med et hook, og juster cellestørrelsen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: da
sourceHash: "ee55e3ed023ec27a"
---

# Sikkerhedskopiering på kritisk niveau

Et repository, der kun må miste minutter og ikke en hel dag, angiver et beskyttelsesmål. Snapshots kører derefter med korte mellemrum, kun ændrede celler uploades, og kontoen holder øje med målet.

## Angiv et mål

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mål, hvor meget repositoryet ændrer sig, med `rdc backup churn`. Resultatet giver en fremskrivning og en anbefaling af cellestørrelse.
2. Angiv målet for ét repository med `--repo-rpo <repo>=<duration>`, eller for alle repositories, som strategien dækker, med `--rpo <duration>` (mindst `5m`, `none` fjerner det).
3. Læs overslaget over den månedlige udgift, som kommandoen udskriver. Et repository uden en måling afvises, indtil `churn` har kørt, eller `--no-estimate` angives. `--dry-run` viser ændringen uden at gemme den.

Målet er et tabsvindue: tiden mellem den seneste ændring, en gendannelse kan bringe tilbage, og et nedbrud, inklusive uploadtiden. En kørsel, der slutter senere end målet, tæller som et brud på målet, selv når snapshottet lykkes. `rdc machine health` viser det opnåede tal ved siden af målet.

Et uændret repository registrerer en `unchanged`-kørsel i stedet for et nyt snapshot. Hver kørsel har en frist, så en kørsel, der hænger, stoppes og tæller som et brud. Repositories på samme maskine deler én kørselsplads.

## Advarsler om brud på målet

En strøm med et mål sender sin egen advarsel, når den næste kørsel er forsinket, eller de seneste tre kørsler ikke har nået målet, højst én gang pr. strøm pr. 6 timer. Advarslen nævner målet, det opnåede tal og årsagen. Registreringen kører hver time, så en advarsel kan komme op til en time efter et brud. En strøm uden mål bliver i den daglige oversigt.

## Hook før sikkerhedskopiering

Et repository kan sætte sin applikation i ro omkring frysningen med to valgfrie Rediaccfile-funktioner.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Ved en varm kørsel kører `backup_prepare`, filsystemet fryses, og `backup_finish` kører altid bagefter, også efter en mislykket forberedelse. Upload starter først, når `backup_finish` er færdig, så applikationen holdes aldrig tilbage under uploaden. Hver funktion får som standard timeout efter 30 sekunder (højst 300) og stoppes derefter. Et snapshot, der brugte hooket, registreres som `app-quiesced`, og et uden som `crash-consistent`. En kold kørsel bruger aldrig hooket.

Hooket er kode fra repositoryet og kører uden adgangsoplysningerne til sikkerhedskopiering. Et hook, der fejler eller får timeout, registreres og rapporteres, og en `backup_finish`, der fik timeout, giver straks en advarsel, fordi applikationen måske stadig står i ro.

## Cellestørrelse

Standardcellen er 4 MiB. Et repository med mange små, spredte skrivninger, for eksempel et maillager, uploader langt færre bytes ved 1 MiB, mens store, samlede skrivninger ikke vinder noget ved en mindre celle. `rdc backup churn` anbefaler en størrelse, og `--repo-cell-size mail=1M` anvender den med `strategy set`.

Ændrer du cellestørrelsen, starter repositoryet forfra: alle celler uploades igen og regnes som aktive, indtil opbevaringspolitikken har fjernet den gamle kæde. Forks på det gamle gitter holder op med at deduplikere. En planlagt kørsel ændrer aldrig gitteret af sig selv. En størrelse, der ville dele imaget i mere end 262.144 celler, afvises.

## Relateret

- [Opbevaring og lagerplads](/da/docs/backup-restore-retention)
- [Planlagte sikkerhedskopier](/da/docs/backup-restore-schedules)
- [Verificer og reparer](/da/docs/backup-restore-verify)
