---
title: Omejitve in kvote
description: >-
  Referenca omejitev, največjih vrednosti in kvot, ki veljajo za repozitorije,
  storitve, omrežje in shrambo v Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: sl
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Omejitve in kvote

Na tej strani so zbrane omejitve, ki vplivajo na uvedbo. Tri so toge in se s strojno opremo ne spremenijo: 61 storitev na repozitorij, najmanj jedro Linux 6.1 in omejitev Let's Encrypt za število potrdil na domeno. Vse drugo je prožno in raste s strojem. Številke, odvisne od paketa (velikost repozitorija, uporabniki, repozitoriji, gostovana shramba varnostnih kopij), so na [strani s cenami](/sl/pricing).

## Storitve na repozitorij

Repozitorij lahko hkrati poganja do **61 storitev**. Vsaka storitev dobi svoj zasebni naslov IP, naslovni blok repozitorija pa ima 61 mest. Če dosežete mejo, to običajno kaže na težavo v arhitekturi: stranske vsebnike in nadzorne agente prestavite v ločen repozitorij ali zmanjšajte število neodvisnih procesov.

## Repozitoriji in forki

Toge omejitve števila repozitorijev na stroj ni. Odločajo disk, RAM in CPU:

| Vir | Vpliv |
|---|---|
| Disk | Vsak repozitorij je šifriran in shranjen v področju shrambe podatkov, v katerem mora biti dovolj prostora za vse repozitorije |
| RAM | Vsak delujoči repozitorij zažene svoj demon Docker in vsebnike |
| CPU | Vzporedni zagoni, varnostno kopiranje in forkanje začasno povečajo obremenitev |

Na strojih z 32 GB RAM in 500 GB prostora običajno teče 100 ali več repozitorijev. Tudi forki nimajo omejitve. Fork si nespremenjene podatke deli z izvirnikom, ima svoje naslove in svoj demon Docker, disk pa zaseda le za podatke, zapisane po ustvarjanju.

## Shramba podatkov in velikost repozitorija

Shramba podatkov je področje stalne velikosti, ustvarjeno ob nastavitvi stroja. Sama od sebe nikoli ne raste.

- Priporočeni minimum je 50 GB, največ pa toliko, kolikor je velik disk.
- [Povečajte bazen](/sl/docs/setup-datastore#grow-a-datastore) ročno. Tisti iz nastavitve stroja se povečuje med uporabo, dodatni lokalni pa takrat, ko ne deluje.
- Področje potrebuje **jedro Linux 6.1 ali novejše**.

Vsak repozitorij ima največjo velikost, določeno ob ustvarjanju, privzeto 10 GB. Spremenite jo ročno z `rdc repo resize` ali nastavite [pravilo za samodejno velikost](/sl/docs/repositories-storage#automatic-size-policy), da ga stroj med delovanjem povečuje do izrecno določene zgornje meje. Samodejno rastejo samo repozitoriji, področje nikoli. Repozitorij zasede le toliko, kolikor je zapisano, [`repo trim`](/sl/docs/repositories-storage#reclaim-space-with-trim) pa sproščeni prostor vrne področju. Kvote lahko skupaj presežejo velikost področja, zato spremljajte [poročilo o stanju shrambe](/sl/docs/monitoring#storage-health).

## CLI

| Omejitev | Vrednost |
|---|---|
| Sočasni ukazi `rdc` na stroj | Neomejeno; vsak odpre svojo povezavo SSH |
| Vzporedni zagoni repozitorijev (`repo up --all`) | Privzeto 3, nastavite z `--concurrency` |
| Dolžina seje `rdc` | Brez časovne omejitve |

## Povezane strani

- [Vrata, poti in potrdila](/sl/docs/limits-networking)
- [Omejitve in kvota varnostnih kopij](/sl/docs/limits-backups)
- [Podprti sistemi in omejitve kontrolnih točk](/sl/docs/limits-platform)
- [Zahteve](/sl/docs/requirements)
