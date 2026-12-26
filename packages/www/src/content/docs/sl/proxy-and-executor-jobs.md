---
title: Opravila, listki in preverjanje stanja
description: Kako ukazi za stroje tečejo kot opravila, kako se odjemalci znova priključijo in kaj se zgodi z nadaljnjimi koraki
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: sl
sourceHash: "5d54f2b562339fb8"
---

# Opravila, listki in preverjanje stanja

Vsak ukaz za stroj teče na stroju kot opravilo. Prekinjena povezava dela nikoli ne ustavi in vsak odjemalec lahko opravilo znova prevzame po njegovem ID. Model izvajanja je opisan na strani [Proxy in izvajalnik](/sl/docs/proxy-and-executor).

## Okno za priključitev

Izvajalnik dogodke opravila pretaka do 20 sekund, v času tišine pa vsakih 10 sekund pošlje utrip.

- Opravilo, ki se konča znotraj okna, vrne rezultat v isti zahtevi.
- Daljše opravilo vrne `state: running` z ID opravila, po vrstici, ki navede stroj in morebitna prekrivajoča se opravila.

Odjemalec nato preverja nove dogodke po zadnji videni vrstici, med praznimi odgovori čaka vse dlje in lahko opravilo prekliče. Za oba klica velja isti pravilnik kot za ukaz, ki je opravilo zagnal.

## Upravljanje opravil iz CLI

Vsak zagon zapiše listek v konfiguracijsko mapo CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` se konča z izhodno kodo opravila. Če je opravilo uspelo, nadaljnji korak pa je spodletel ali še čaka, se ukaz konča s kodo 1. Ctrl-C med spremljanjem prekine samo priključitev, opravila ne prekliče.

## Nadaljnji koraki

Delo, ki sledi opravilu, na primer zapis rezultata v konfiguracijo ali izpis seznama, je **korak**, zabeležen na listku in na stroju. Korak se izvede enkrat, tam, kjer konec opravila opazijo najprej: v samem ukazu, v `rdc job wait`, v obvestilu, ki ga izpiše naslednji ukaz, ali pri preverjanju izvajalnika.

- Korak ob uspehu se izvede samo, če je opravilo uspelo. Korak ob napaki, na primer povrnitev, se izvede samo, če je opravilo spodletelo ali bilo preklicano.
- Opravilo, ki se konča znotraj okna za priključitev, dokonča svoje korake, tudi če se je odjemalec odklopil.
- Koraki se izvedejo samo za konfiguracijo, ki je opravilo zagnala. Vsaka druga konfiguracija prikaže `N steps pending for config <name>`.
- Obvestilo naslednjega ukaza čakajoče korake izvaja do 20 sekund, samo pri interaktivnih zagonih z besedilnim izhodom. Z `-o json`, `-q` ali MCP ne izvede ničesar in na stderr izpiše `steps pending: rdc job wait <id>`.
- Korak, ki se izvede po koncu svojega ukaza, ne naredi ničesar, če se je to, čemur je bil namenjen, medtem spremenilo. Preden nekaj trajno izbriše, vpraša človeka za terminalom; kadar noben človek ne more odgovoriti, tega ne izbriše in navede ukaz, ki ga je treba zagnati.
- Dokler koraki čakajo, storitev teče naprej, zamujajo pa imena DNS, sinhronizacija potrdil, izpis URL po `repo up`, urniki varnostnih kopij forka, selitve ali obnovitve ter osnovni zapis za naslednji push. `rdc job list` prikaže `steps pending`.

## Prekrivajoča se opravila

Zagon, ki se prekriva z opravilom v teku na istem repozitoriju ali stroju, izpiše opozorilo z ukazom, s katerim se priključite temu opravilu. Kadar pravilnik prekrivanja zagon zavrne, se ukaz konča s 15 (`BUSY`), zavrnitev pa našteje prekrivajoča se opravila.

## Ukazi, ki niso opravila

Interaktivni ukazi (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), prenosi na strani odjemalca (`repo sync upload`, `download` in `status`, `backup upload` in `download`), ukazi `job`, `serve`, `cluster kubeconfig` in `machine access push` ne tečejo kot opravila. Lokalni deli OpenTofu pri `machine provision` in `deprovision` tečejo pri odjemalcu. Vsak drug ukaz za stroj je opravilo.

## Hramba

| Opravilo | Hrani se |
|---|---|
| Končano opravilo, ki samo bere | 1 uro |
| Katero koli drugo končano opravilo | 7 dni |
| Opravilo z neprevzetim korakom | 7 dni |
| Opravilo v teku | Nikoli se ne odstrani |

Čakalna mapa hrani največ 2000 končanih opravil in 256 MiB, najstarejša se odstranijo najprej, opravila z neprevzetimi koraki pa se preskočijo. Čiščenje se zažene ob začetku opravila, največ enkrat na uro.

## Povezane strani

- [Proxy in izvajalnik](/sl/docs/proxy-and-executor)
- [Spletna konzola](/sl/docs/web-console)
- [Dostop izvajalnika in prepustnice za stroje](/sl/docs/proxy-and-executor-access)
