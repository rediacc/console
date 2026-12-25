---
title: "Autostart og genopretning"
description: "Hvordan autostart starter repositories ved opstart, hvordan den periodiske afstemning genopretter repositories, der går ned senere, og hvordan du undersøger genopretningens status."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: da
sourceHash: "03b14ffb143cdc05"
---

# Autostart og genopretning

Repositories med autostart slået til starter af sig selv, når maskinen starter. Går et af dem ned bagefter, får en periodisk afstemning det op igen uden at spørge og uden manuel genstart. Hvordan du slår autostart til og fra, er beskrevet i [Tjenester: Autostart ved opstart](/da/docs/services-autostart).

## Sådan virker autostart

Når du slår autostart til, tilføjes en tilfældig nøglefil som en ekstra oplåsningsmetode på repositoryets krypterede volumen, så maskinen kan montere det uden disknøglen. Disknøglen virker fortsat uændret. Ved opstart monterer enheden `rediacc-autostart.service` hvert repository med autostart, starter dets Docker-daemon og kører Rediaccfile-hooket `up()`. Ved nedlukning kører den `down()`, stopper Docker og lukker volumenerne.

> **Sikkerhedsbemærkning:** nøglefilen åbner repositoryet uden disknøglen. Enhver med root på maskinen kan montere repositories med autostart. Vej det op mod trusselsmodellen, før du slår autostart til på følsomme repositories.

Repositories, der er oprettet, før den hurtige oplåsning med nøglefil fandtes, bruger flere sekunder på nøgleafledning ved hver montering. Operatøren skal konvertere dem på maskinen, mens repositoryet er afmonteret.

## Den periodiske afstemning

Autostart ved opstart kører én gang pr. opstart, og routerens watchdog genstarter kun containere i et monteret repository med en kørende Docker-daemon. Afstemningen dækker resten. Enheden `rediacc-autostart-reconcile.timer` udløses cirka hvert 3. minut og kontrollerer hvert repository med autostart:

1. Er volumenet monteret?
2. Kører dets Docker-daemon?
3. Er dets tjenester oppe?

Når en kontrol fejler, monterer afstemningen volumenet, starter daemonen og kører `up()` ved hjælp af nøglefilen. Sunde repositories, repositories, der ejes af en igangværende [kold sikkerhedskopi](/da/docs/backup-restore-cold), og repositories i deres ventetid springes over.

| Lag | Håndterer |
|-------|---------|
| Routerens watchdog | En container, der er gået ned i et sundt repository |
| Afstemningen | Et repository, hvis volumen eller Docker-daemon er forsvundet |

## Ventetid og fejlmarkører

Et repository, der ikke kan genoprettes, forsøges igen med stigende mellemrum.

| Antal fejl | Ventetid før næste forsøg |
|---------------|------------------------------|
| 1 | 1 minut |
| 2 | 2 minutter |
| 3 | 5 minutter |
| 4 | 15 minutter |
| 5 | 30 minutter |
| 6 og derover | 60 minutter |

Efter 5 fejl i træk skriver afstemningen en markørfil og logger en fejl. Markøren overlever logrotation og betyder, at repositoryet kræver operatørens opmærksomhed. Den automatiske genopretning fortsætter med ét forsøg hvert 60. minut. En vellykket genopretning fjerner markøren.

Typiske årsager:

- En repository-licens, der ikke er betroet eller er udløbet.
- En slettet nøglefil, så der ikke er nogen måde at montere på uden disknøglen.
- En defekt Rediaccfile, for eksempel en syntaksfejl eller en `up()`, der altid fejler.

## Undersøg genopretningen

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Hver markørfil er navngivet efter et repositorys GUID. Find det tilhørende navn med `rdc repo list`. Når du har rettet årsagen, kommer næste forsøg inden for 60 minutter. Vil du have et nyt forsøg, næste gang timeren udløses, så slet markøren og den gemte ventetid:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Relateret

- [Tjenester: Autostart ved opstart](/da/docs/services-autostart)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
