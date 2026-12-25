---
title: "Ograničenja resursa repozitorija"
description: "Ograničite memoriju, CPU, disk I/O i broj procesa repozitorija te mu dodijelite RAM volumen."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: hr
sourceHash: "80b5e823cf4a4121"
---

# Ograničenja resursa repozitorija

Repozitorij prema zadanim postavkama nema ograničenje memorije, CPU-a ni I/O-a, pa jedan opterećen repozitorij može oduzeti resurse domaćinu i svim drugim repozitorijima na njemu. Ograničenje se odnosi na repozitorij u cjelini: njegove spremnike, funkcije `up()` i `down()` iz njegove datoteke Rediaccfile i njegov RAM volumen.

## Postavljanje ograničenja

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Zastavica | Značenje |
|---|---|
| `--memory-max` | Gornja granica memorije (`10G`). Na granici se jedan od spremnika repozitorija prekida zbog nedostatka memorije (OOM), a ništa izvan repozitorija |
| `--memory-high` | Prag usporavanja ispod gornje granice, iznad kojega se memorija oslobađa agresivnije |
| `--cpu-max` | Gornja granica CPU-a u jezgrama (`4`, `2.5`) ili kao postotak (`250%`) |
| `--io-max` | Ograničenje diska: bilo koji podskup od `rbps=`, `wbps=` (bajtovi u sekundi), `riops=`, `wiops=` (operacije u sekundi) |
| `--pids-max` | Gornja granica broja procesa |
| `--ram-volume` | Veličina RAM volumena (pogledajte u nastavku) |
| `--clear-limits` | Uklanja sva ograničenja i RAM volumen |
| `--force` | Dopušta granicu memorije manju od trenutačne potrošnje repozitorija |

- Vrijednost `max` uklanja jedno ograničenje, primjerice `--memory-max max` ili `--io-max wbps=max`.
- Izmjena se primjenjuje na pokrenuti repozitorij bez ponovnog pokretanja.
- Kad se granica dosegne, prekida se samo spremnik s najvećim procesom. Ostali spremnici i svi drugi repozitoriji nastavljaju raditi.
- `rdc machine status` prikazuje potrošnju memorije u odnosu na granicu, prekide zbog nedostatka memorije i RAM volumen te navodi svaki repozitorij bez ograničenja memorije.

## Tko može mijenjati ograničenja

Spremnici repozitorija, datoteka Rediaccfile i terminalske sesije ne mogu ni čitati ni mijenjati njegova ograničenja. AI agentu koji mijenja ograničenja grand repozitorija potrebna je varijabla `REDIACC_ALLOW_GRAND_REPO`, kao i za dodjelu putanje. Za fork ne treba ništa.

Fork nasljeđuje ograničenja i RAM volumen svog izvornika, pa fork ograničenog repozitorija nikad ne radi bez ograničenja.

## RAM volumen

`--ram-volume 8G` daje repozitoriju RAM disk na `.ram` unutar njegove točke montiranja. Spremnici povezuju putanju unutar njega kao i svaku putanju repozitorija, primjerice `./.ram/data:/var/lib/data`.

Memorija koju volumen zauzme ulazi u granicu memorije, pa granica mora biti najmanje 1 GB veća od veličine volumena. `--memory-max 10G --ram-volume 8G` se prihvaća, a `--memory-max 8G --ram-volume 8G` se odbija.

| Događaj | Što se gubi |
|---|---|
| `repo down --unmount`, planirano ponovno pokretanje | Sve što `down()` ne spremi |
| Pad sustava, nestanak struje, neplanirano ponovno pokretanje | Sve od posljednjeg izvršavanja funkcije `down()` |
| Sigurnosna kopija ili fork | Volumen nije dio slike. Funkcija `up()` forka obnavlja iz posljednjeg spremanja izvornika |

Dok je volumen montiran, `up()` i `down()` dobivaju `REDIACC_RAM_DIR`. Obrazac: u `up()` obnovite spremljene podatke u `$REDIACC_RAM_DIR` samo kad `$REDIACC_RAM_DIR/.restored` ne postoji, a zatim stvorite tu oznaku. U `down()` zaustavite usluge, a zatim kopirajte podatke u direktorij za spremanje u repozitoriju.

## Odlazni promet forka

`--egress <policy>` određuje što fork smije dosegnuti na mreži: `none`, `registry`, `open` ili popis domaćina odvojenih zarezima. `--egress-shells bound|exempt` određuje slijede li terminalske i VS Code ljuske to pravilo.

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Pohrana i veličina repozitorija](/hr/docs/repositories-storage)
- [Usluge](/hr/docs/services)
