---
title: "Rješavanje problema: Docker"
description: "Riješite probleme sa spremnicima na pogrešnom Docker daemonu, spremnicima bez mreže i daemonom repozitorija koji ne radi nakon nadogradnje Rediacc agenta."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: hr
sourceHash: "baaa161ad9ff5978"
---

# Rješavanje problema: Docker

Svaki repozitorij pokreće vlastiti Docker daemon, izoliran od hosta i od ostalih repozitorija. Većina iznenađenja sa sustavom Docker nastaje zbog komunikacije s pogrešnim daemonom ili zbog te izolacije.

## Docker naredbe koriste pogrešan daemon

Svaki repozitorij ima vlastiti Docker daemon. Docker naredbe pokrećite kroz ljusku repozitorija, koja bira ispravan daemon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Spremnici koji se pojave u Docker instalaciji samog hosta obično dolaze od `sudo docker` u datoteci Rediaccfile. `sudo` odbacuje okruženje koje bira daemon repozitorija, a Rediacc blokira taj poziv. Uklonite `sudo`: funkcije datoteke Rediaccfile već rade s potrebnim ovlastima.

## Nema mreže unutar `docker run`

Spremnik pokrenut običnim `docker run` unutar ljuske repozitorija nema usmjerivu mrežu, pa `apt update`, `pip install` i `curl` ne uspijevaju zbog DNS-a. To je namjerno: repozitoriji su međusobno izolirani, a usluge pokrenute pomoću `renet compose` dobivaju vlastite adrese. Za jednokratni spremnik dodajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Za produkcijske usluge koristite datoteku Rediaccfile ([Usluge](/hr/docs/services)).

## Daemon ne radi nakon nadogradnje Rediacc agenta

Docker konfiguracija repozitorija ponovno se izrađuje pri svakom pokretanju, pa migracija nije potrebna. Ponovno pokrenite daemone repozitorija na instaliranoj verziji, jedan po jedan repozitorij. Time se ponovno pokreću spremnici svakog repozitorija:

```bash
rdc machine restart-services server-1 --include-docker
```

Ako jedan repozitorij i dalje ne radi, zaustavite ga i pokrenite, a zatim pročitajte nalaze za stroj:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Povezano

- [Rješavanje problema](/hr/docs/troubleshooting)
- [Usluge](/hr/docs/services)
