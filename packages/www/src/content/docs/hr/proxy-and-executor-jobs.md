---
title: Poslovi, zapisi o poslovima i provjera stanja
description: Kako se naredbe za strojeve izvršavaju kao poslovi, kako se klijenti ponovno priključuju i što se događa s daljnjim koracima
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: hr
sourceHash: "5d54f2b562339fb8"
---

# Poslovi, zapisi o poslovima i provjera stanja

Svaka naredba na razini stroja izvršava se na stroju kao posao. Prekinuta veza nikad ne zaustavlja rad, a svaki klijent može ponovno preuzeti posao po njegovu ID-u. Model izvršavanja opisuje stranica [Proxy i izvršitelj](/hr/docs/proxy-and-executor).

## Razdoblje priključenosti

Izvršitelj šalje događaje posla do 20 sekundi, uz signal života svakih 10 sekundi dok nema drugih događaja.

- Posao koji završi unutar tog razdoblja vraća rezultat u istom zahtjevu.
- Dulji posao vraća `state: running` s ID-om posla, nakon retka koji navodi stroj i sve poslove koji se preklapaju.

Klijent zatim redovito provjerava ima li novih događaja nakon posljednjeg retka koji je vidio, uz sve dulje razmake dok ih nema, i može otkazati posao. Oba poziva primjenjuju ista pravila kao naredba koja je posao pokrenula.

## Upravljanje poslovima iz CLI-ja

Svako pokretanje stvara zapis o poslu u konfiguracijskom direktoriju CLI-ja.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` završava s izlaznim kodom posla. Ako je posao uspio, ali neki daljnji korak nije uspio ili još čeka, naredba završava s kodom 1. Ctrl-C tijekom praćenja odvaja vas bez otkazivanja posla.

## Daljnji koraci

Rad koji slijedi nakon posla, poput upisa rezultata u konfiguraciju ili ispisa popisa, jest **korak** zabilježen u zapisu o poslu i na stroju. Korak se izvršava jednom, ondje gdje se prvi put primijeti da je posao završio: u samoj naredbi, u `rdc job wait`, u obavijesti koju ispiše sljedeća naredba ili kad izvršitelj provjeri stanje.

- Korak za uspjeh izvršava se samo ako je posao uspio. Korak za neuspjeh, poput vraćanja na prethodno stanje, izvršava se samo ako posao nije uspio ili je otkazan.
- Posao koji završi unutar razdoblja priključenosti dovršava svoje korake i ako se klijent odspojio.
- Koraci se izvršavaju samo za konfiguraciju koja je pokrenula posao. Svaka druga konfiguracija prikazuje `N steps pending for config <name>`.
- Obavijest sljedeće naredbe izvršava korake na čekanju do 20 sekundi, i to samo pri interaktivnom pokretanju s tekstnim ispisom. Uz `-o json`, `-q` ili MCP ne izvršava ništa, nego na stderr ispisuje `steps pending: rdc job wait <id>`.
- Korak koji se izvršava nakon što je njegova naredba završila ne čini ništa ako se ono čemu je bio namijenjen u međuvremenu promijenilo. Prije nego što nešto trajno izbriše, pita osobu za terminalom; kada nijedna osoba ne može odgovoriti, to ne briše i navodi naredbu koju treba pokrenuti.
- Dok koraci čekaju, usluga i dalje radi, ali kasne DNS nazivi, sinkronizacija certifikata, popis URL-ova nakon `repo up`, rasporedi sigurnosnih kopija forka, migracije ili obnove te osnovni zapis za sljedeći push. `rdc job list` prikazuje `steps pending`.

## Preklapanje poslova

Pokretanje koje se preklapa s aktivnim poslom na istom repozitoriju ili stroju ispisuje upozorenje s naredbom kojom se priključujete tom poslu. Ako pravila o preklapanju odbiju pokretanje, naredba završava s kodom 15 (`BUSY`), a odbijanje navodi poslove koji se preklapaju.

## Naredbe koje nisu poslovi

Interaktivne naredbe (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), prijenosi na strani klijenta (`repo sync upload`, `download` i `status`, `backup upload` i `download`), naredbe `job`, `serve`, `cluster kubeconfig` i `machine access push` ne izvršavaju se kao poslovi. Lokalni OpenTofu dijelovi naredbi `machine provision` i `deprovision` izvršavaju se na klijentu. Sve ostale naredbe na razini stroja su poslovi.

## Čuvanje

| Posao | Čuva se |
|---|---|
| Završeni posao koji samo čita | 1 sat |
| Svaki drugi završeni posao | 7 dana |
| Posao s nepreuzetim korakom | 7 dana |
| Posao u tijeku | Nikad se ne uklanja |

Red poslova sadrži najviše 2000 završenih poslova i 256 MiB, najprije se uklanjaju najstariji, a poslovi s nepreuzetim koracima se preskaču. Čišćenje se pokreće kad posao počne, najviše jednom na sat.

## Povezano

- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
- [Web-konzola](/hr/docs/web-console)
- [Pristup izvršitelja i propusnice za strojeve](/hr/docs/proxy-and-executor-access)
