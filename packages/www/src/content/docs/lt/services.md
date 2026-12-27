---
title: Paslaugos
description: >-
  Diekite ir valdykite konteineriuose veikiančias paslaugas su Rediaccfile:
  paleidimas, stabdymas, masinės operacijos ir compose taisyklės, kurių laikosi
  kiekviena paslauga.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: lt
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Paslaugos

Paslaugos yra saugyklos vykdomi konteineriai. **Rediaccfile**, saugykloje esantis Bash scenarijus, apibrėžia, kaip jos paleidžiamos ir stabdomos, o `renet compose`, įrenginyje veikiančio Rediacc agento komanda, jas vykdo pačios saugyklos Docker demone.

## Rediaccfile

Rediaccfile vadinasi `Rediaccfile` arba `rediaccfile` ir yra saugyklos šakniniame kataloge arba pirmo lygio pakatalogyje. Paslėpti katalogai praleidžiami. Failas įtraukiamas (source), todėl jo funkcijos veikia viename komandų apvalkale ir mato eksportuotą aplinką.

| Funkcija | Kada vykdoma | Nesėkmės atveju |
|---|---|---|
| `up()` | Saugykla paleidžiama | Nesėkmė šakniniame kataloge sustabdo viską. Nesėkmė pakatalogyje įrašoma į žurnalą, o kiti vykdomi toliau |
| `down()` | Saugykla stabdoma | Pagal galimybes: bandomas vykdyti kiekvienas Rediaccfile |
| `health()` | Vykdoma būklės patikra | Išėjimo kodas `0` gerai, `1` įspėjimas, `2` klaida, `75` dar šyla |
| `repair()` | `rdc repo repair` | Pataiso tai, apie ką pranešė to paties failo `health()` |

Visos funkcijos neprivalomos. Mažiausias failas:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Naudokite `renet compose --`, o ne `docker compose`: ji pritaiko pagrindinio kompiuterio tinklą, priskiria IP adresus ir prideda tarpiniam serveriui (proxy) reikalingas žymas, o paprasta `docker compose` atmetama. Nenaudokite `sudo docker`: `sudo` pašalina `DOCKER_HOST`, ir Rediacc tai blokuoja.

### Eiliškumas ir išdėstymas

`up` pirmiausia vykdo šakninį katalogą, tada pakatalogius nuo A iki Z. `down` vykdo pakatalogius nuo Z iki A, o tada šakninį katalogą. Kiekviena nepriklausoma paslaugų grupė gauna atskirą pakatalogį su savo Rediaccfile ir compose failu.

### Aplinka

| Kintamasis | Aprašymas |
|---|---|
| `REDIACC_WORKING_DIR` | Saugyklos prijungimo kelias |
| `REDIACC_REPOSITORY` | Saugyklos GUID |
| `REDIACC_NETWORK_ID` | Izoliuotos saugyklos aplinkos identifikatorius |
| `DOCKER_HOST` | Pačios saugyklos Docker demonas |
| `{SERVICE}_IP` | Kiekvienos paslaugos adresas, pavyzdžiui, `POSTGRES_IP` |

Būklės patikra, taisymas, laiko ribos ir išjungimo elgsena aprašyti puslapyje [Rediaccfile gyvavimo ciklas](/lt/docs/services-lifecycle).

## Paleidimas ir stabdymas

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` prireikus prijungia saugyklą, paleidžia jos Docker demoną, pagal compose failus sudaro paslaugų žemėlapį ir įvykdo `up()` kiekviename Rediaccfile. Tada išvestyje išvardijami kiekvienos paslaugos tarpinio serverio maršrutai, o pasirinktiniai domenai rodomi kaip pagrindinis URL. 

| Parinktis | Taikoma | Aprašymas |
|---|---|---|
| `--no-start` | `up` | Prijungti ir paruošti nevykdant `up()` |
| `--no-wait` | `up` | Baigti komandą, kai tik konteineriai paleidžiami. Būklės patikros baigiamos fone |
| `--unmount` | `down` | Taip pat sustabdyti Docker demoną ir atjungti saugyklą |
| `--skip-router-restart` | abiem | Neatnaujinti tarpinio serverio maršrutų |

Po `up()` kiekviena HTTP paslauga tikrinama, kol ima priimti ryšius, kad pirmoji užklausa negautų tarpinio serverio 502 klaidos. Tikrinimas nutraukiamas po 15 sekundžių, o `--no-wait` jį praleidžia.

## Masinės operacijos

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` sustabdo ir atšakas. `up --all` atšakas paleidžia tik su `--include-forks` ir įvardija kiekvieną, kurią praleidžia, kartu su ją paleidžiančia komanda.

| Parinktis | Aprašymas |
|---|---|
| `--include-forks` | Tik `up`: paleisti ir atšakas |
| `--dry-run` | Parodyti, kas įvyktų |
| `--parallel` | Tik `up`: vykdyti operacijas lygiagrečiai |
| `--concurrency <n>` | Tik `up`: didžiausias vienu metu vykdomų operacijų skaičius (numatytasis 3) |

## Paslaptys compose failuose

Nelaikykite tikrų prisijungimo duomenų saugyklos compose ir `.env` failuose, nes atšakos juos paveldi. [Saugyklos paslaptys](/lt/docs/repositories-secrets) įterpiamos diegimo metu ir į atšakas nekopijuojamos.

## Susiję puslapiai

- [Rediaccfile gyvavimo ciklas](/lt/docs/services-lifecycle): būklės patikra, taisymas, laiko ribos
- [Teisės ir galimybės](/lt/docs/services-privileges)
- [Paslaugų tinklas](/lt/docs/services-networking)
- [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart)
- [Tinklas](/lt/docs/networking) ir [CLI ir serverio agentas](/lt/docs/cli-and-server-agent)
