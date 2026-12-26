---
title: "Saugyklos vieta ir dydis"
description: "Keiskite saugyklos dydį, su trim grąžinkite atlaisvintą vietą į telkinį ir leiskite įrenginiui automatiškai didinti saugyklas bei vykdyti trim."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: lt
sourceHash: "b29fc2faf638eb21"
---

# Saugyklos vieta ir dydis

Saugyklos dydis yra maksimumas, o ne iš anksto priskirta vieta: saugykla duomenų talpykloje užima tiek vietos, kiek duomenų iš tikrųjų įrašyta. Jai valdyti skirti trys įrankiai: dydžio keitimas maksimumui, trim atlaisvintiems blokams grąžinti į telkinį ir dydžio taisyklė, kuri abu darbus atlieka automatiškai.

## Dydžio keitimas

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` veikia, kai saugykla prijungta, ir negali jos sumažinti. Prieš `repo resize` saugyklą reikia atjungti (`rdc repo down my-app --unmount`).

## Vietos atlaisvinimas su trim

Ištrynus failus saugyklos viduje, vieta atsilaisvina tik tai saugyklai. `repo trim` grąžina tuos blokus į bendrą duomenų talpyklos telkinį veikiant, be prastovos.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Saugykla, kurios atsarginė kopija šiuo metu daroma, praleidžiama ir apie tai pranešama, nes kopija tebenaudoja jos blokus.
- Antras trim iškart po pirmojo praneša 0 baitų. Taip ir turi būti.
- `--docker` niekada nepašalina pažymėtų (tagged) atvaizdų. `--docker-volumes` pašalina ir nenaudojamus tomus, taigi ištrina duomenis, ir ši parinktis yra tik CLI. `--docker` vykdomas net ir darant atsarginę kopiją.

Kruopščiau saugyklos Docker duomenis išvalysite su `rdc repo prune` (be `--apply` tai tik bandomasis paleidimas).

## Automatinė dydžio taisyklė

Taisyklė įjungia automatinį didinimą veikiant ir suplanuotą trim. Įrenginys taisykles taiko kas kelias minutes.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Parinktis | Reikšmė | Numatytoji |
|---|---|---|
| `--auto-grow` | Didinti veikiant, kai failų sistema peržengia slenkstį | išjungta |
| `--max-quota` | Automatinio didinimo lubos. Privaloma su `--auto-grow`: ją nustatydami sutinkate, kad saugykloms būtų leista daugiau vietos, nei telkinyje yra | nėra |
| `--grow-threshold` | Failų sistemos užpildymo procentas, nuo kurio didinama | 85 |
| `--grow-step` | Vieno didinimo žingsnis: absoliutus (`10G`) arba procentais (`20%`) | 20% |
| `--grow-when-free-bytes` | Didinti ir tada, kai laisvos vietos lieka mažiau nei nurodyta | išjungta |
| `--auto-trim` | Vykdyti suplanuotą trim | išjungta |
| `--trim-interval` | Mažiausias valandų skaičius tarp trim | 24 |

Apsaugos:

- Automatiškai nedidinama, kai laisvos telkinio vietos lieka mažiau nei rezervas.
- Automatinis didinimas palaukia tarp dviejų tos pačios saugyklos didinimų ir niekada neviršija `--max-quota`.
- Automatiškai niekas nemažėja. Sumažinti maksimumą galima tik rankiniu būdu, su `repo resize`, kai saugykla atjungta.
- Atskiros saugyklos nustatymas turi pirmenybę prieš viso įrenginio numatytąjį, o pakartotas `policy set` pakeičia tik nurodytas parinktis.

Ta pati komanda nustato ir [išteklių ribas](/lt/docs/repositories-limits).

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Išvalymas](/lt/docs/pruning)
- [Stebėjimas](/lt/docs/monitoring)
