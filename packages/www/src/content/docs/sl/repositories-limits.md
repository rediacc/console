---
title: "Omejitve virov repozitorija"
description: "Omejite pomnilnik, CPU, V/I diska in število procesov repozitorija ter mu dodajte nosilec v RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sl
sourceHash: "80b5e823cf4a4121"
---

# Omejitve virov repozitorija

Repozitorij privzeto nima omejitve pomnilnika, CPU ali V/I, zato lahko en obremenjen repozitorij jemlje vire gostitelju in vsem drugim repozitorijem na njem. Omejitev velja za repozitorij kot celoto: za njegove vsebnike, `up()` in `down()` iz datoteke Rediaccfile ter za njegov nosilec v RAM.

## Nastavitev omejitev

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Zastavica | Pomen |
|---|---|
| `--memory-max` | Zgornja meja pomnilnika (`10G`). Ko je dosežena, sistem zaradi pomanjkanja pomnilnika (OOM) prisilno ustavi enega od vsebnikov repozitorija, zunaj repozitorija pa ničesar |
| `--memory-high` | Prag omejevanja pod zgornjo mejo, nad katerim se pomnilnik močneje sprošča |
| `--cpu-max` | Zgornja meja CPU v jedrih (`4`, `2.5`) ali v odstotkih (`250%`) |
| `--io-max` | Zgornja meja diska: poljubna kombinacija `rbps=`, `wbps=` (bajti na sekundo), `riops=`, `wiops=` (operacije na sekundo) |
| `--pids-max` | Zgornja meja procesov |
| `--ram-volume` | Velikost nosilca v RAM (glejte spodaj) |
| `--clear-limits` | Odstrani vse omejitve in nosilec v RAM |
| `--force` | Dovoli mejo pomnilnika pod trenutno porabo repozitorija |

- Vrednost `max` odstrani posamezno omejitev, na primer `--memory-max max` ali `--io-max wbps=max`.
- Sprememba velja za delujoči repozitorij brez ponovnega zagona.
- Ko je meja dosežena, se prisilno ustavi samo vsebnik z največjim procesom. Drugi vsebniki in vsi drugi repozitoriji delujejo naprej.
- `rdc machine status` prikaže porabo pomnilnika glede na mejo, prisilne ustavitve zaradi OOM in nosilec v RAM ter navede vsak repozitorij brez meje pomnilnika.

## Kdo lahko spreminja omejitve

Vsebniki repozitorija, datoteka Rediaccfile in terminalske seje ne morejo ne brati ne spreminjati njegovih omejitev. Agent UI, ki spreminja omejitve glavnega repozitorija, potrebuje `REDIACC_ALLOW_GRAND_REPO`, tako kot pri dovoljenju za pot. Pri forku ni potrebno nič.

Fork podeduje omejitve in nosilec v RAM svojega izvirnika, zato fork omejenega repozitorija nikoli ne teče brez omejitev.

## Nosilec v RAM

`--ram-volume 8G` da repozitoriju disk v RAM na poti `.ram` znotraj njegovega priklopa. Vsebniki pot v njem priklopijo kot katero koli pot repozitorija, na primer `./.ram/data:/var/lib/data`.

Njegove strani se štejejo v mejo pomnilnika, zato mora meja ostati vsaj 1 GB nad velikostjo nosilca. `--memory-max 10G --ram-volume 8G` je sprejeto, `--memory-max 8G --ram-volume 8G` pa zavrnjeno.

| Dogodek | Kaj se izgubi |
|---|---|
| `repo down --unmount`, načrtovan ponovni zagon | Vse, česar `down()` ne shrani |
| Sesutje, izpad napajanja, nenačrtovan ponovni zagon | Vse od zadnjega `down()` |
| Varnostna kopija ali fork | Nosilec ni del slike. `up()` v forku obnovi podatke, ki jih je izvirnik nazadnje shranil |

Dokler je nosilec priklopljen, `up()` in `down()` prejmeta `REDIACC_RAM_DIR`. Vzorec: v `up()` shranjene podatke obnovite v `$REDIACC_RAM_DIR` samo, kadar `$REDIACC_RAM_DIR/.restored` manjka, nato ta označevalec ustvarite. V `down()` ustavite storitve, nato podatke iz nosilca kopirajte v mapo za shranjene podatke v repozitoriju.

## Odhodni promet forka

`--egress <policy>` določa, kaj sme fork doseči v omrežju: `none`, `registry`, `open` ali z vejicami ločen seznam gostiteljev. `--egress-shells bound|exempt` izbere, ali lupine terminala in VS Code sledijo temu pravilniku.

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Shramba in velikost repozitorija](/sl/docs/repositories-storage)
- [Storitve](/sl/docs/services)
