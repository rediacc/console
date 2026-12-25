---
title: "Spremljanje"
description: "Iz CLI preverite stanje stroja, stanje repozitorijev, vsebnike, storitve in shrambo ter zaženite diagnostiko."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: sl
sourceHash: "3f198cf606092ff9"
---

# Spremljanje

CLI poroča o stanju stroja, njegovih repozitorijev, vsebnikov in storitev ter lokalnega okolja. Vsako preverjanje samo bere in vrne izhodno kodo, zato isti ukazi delujejo ročno in v CI.

## Stanje stroja

```bash
rdc machine health server-1
```

Poročilo zajema sistemske vire, vsebnike, storitve systemd, stanje diskov, priklope in porabo repozitorijev, varnostne kopije, licence, zastarele procese agenta Rediacc, stanje repozitorijev in potrdila posredniškega strežnika. Vsaka ugotovitev ima kodo, resnost (`info`, `warning`, `error` ali `critical`), predmet in podrobnost. Ugotovitve z varnim popravkom imajo tudi `fix`.

| Izhodna koda | Pomen |
|---|---|
| `0` | Ni ugotovitev |
| `1` | Opozorilo |
| `2` | Napaka |
| `3` | Kritično: disk, ki odpoveduje, ali vsebnik oziroma storitev v zanki ponovnih zagonov |

Za celotno poročilo, vključno z `findings` in enim vnosom `repo_health` za vsak repozitorij, dodajte `--output json`.

Potrdila, ki potečejo čez manj kot 21 dni, sprožijo `cert.expiry.near` (opozorilo, pod 7 dnevi napaka). Posredniški strežnik potrdila podaljša 30 dni prej, zato opozorilo pomeni, da podaljšanje že več dni ne uspeva. `acme.challenge.cname-shared` označi zapise DNS, zaradi katerih si podaljšanja nasprotujejo. Oboje odpravi [popravilo](/sl/docs/monitoring-repair).

## Stanje repozitorija

Datoteka Rediaccfile lahko določa funkcijo `health()`: izhod `0` pomeni v redu, `1` opozorilo in `2` napako ([Storitve](/sl/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozitorij brez preverjanja `health()` izpiše **no check** in se konča z `0`; nikoli ni prikazan kot zdrav. Preverjanje, ki mu poteče čas, ki je prekinjeno ali ki ne doseže stroja, je napaka. `rdc machine health` zažene preverjanje vsakega priklopljenega repozitorija in najslabšo raven vključi v lastno izhodno kodo.

## Vsebniki, storitve in repozitoriji

`rdc machine status` sprejme eno zastavico za vsak pogled. Vsak pogled sprejme `--output json`.

| Ukaz | Prikaže |
|---|---|
| `rdc machine status server-1` | Pregled gostitelja, pomnilnika, diska, shrambe podatkov in posameznih repozitorijev |
| `rdc machine status server-1 --containers` | Stanje, zdravje, procesor in pomnilnik vsebnikov ter repozitorij, ki jim pripadajo |
| `rdc machine status server-1 --services` | Enote systemd, stanje in število ponovnih zagonov |
| `rdc machine status server-1 --repositories` | Velikost, stanje priklopa, demon Docker, vsebniki in poraba diska |

`--health-check` doda aktivna preverjanja vsebnikov. `--stability-check` označi neuspele enote in enote z več kot 3 ponovnimi zagoni. `--search <text>` filtrira repozitorije po imenu ali poti priklopa.

## Stanje shrambe

`rdc machine status server-1 --storage-health` poroča o kvoti, dodeljenem prostoru, edinstvenih in skupnih podatkih ter prostoru, ki ga je mogoče sprostiti, za vsak repozitorij, in doda povzetek bazena. Glejte [Stanje shrambe in preverjanje celovitosti](/sl/docs/monitoring-storage).

## Popravilo

`rdc machine repair` uporabi varne popravke za ugotovitve o stanju in preveri znova. Razredi, vzdrževalna okna, popravilo repozitorijev in sidro ACME so opisani na strani [Popravilo](/sl/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` preveri CLI, Node.js, agenta Rediacc, Docker, aktivno konfiguracijo, ključ SSH in podporo za lokalne virtualne stroje. Vsako preverjanje poroča OK, Warning ali Error, izhodna koda pa je ustrezno `0`, `1` ali `2`. Ko kaj ne deluje, najprej zaženite ta ukaz.

## Pripravljenost storitev med uvedbami

Med `repo up` storitve, ki jih Docker označi kot zdrave, takoj veljajo za pripravljene. Druge storitve HTTP se prek TCP preverjajo do 15 sekund. [Preverjanje stanja Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) pri storitvah, ki se zaganjajo počasi, da uvedbi jasen znak pripravljenosti.

## Povezane strani

- [Spremljanje: popravila](/sl/docs/monitoring-repair)
- [Spremljanje: stanje shrambe in preverjanje celovitosti](/sl/docs/monitoring-storage)
- [Odpravljanje težav](/sl/docs/troubleshooting)
- [Storitve](/sl/docs/services)
- [Integracija s SIEM](/sl/docs/siem-integration)
