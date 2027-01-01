---
title: Ribos ir kvotos
description: "Rediacc saugykloms, paslaugoms, tinklui ir duomenų saugyklai taikomų ribų, didžiausių reikšmių ir kvotų žinynas."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: lt
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Ribos ir kvotos

Šiame puslapyje surinktos diegimą ribojančios ribos. Trys jų yra griežtos ir nepriklauso nuo aparatinės įrangos: 61 paslauga vienoje saugykloje, ne senesnis kaip Linux 6.1 branduolys ir Let's Encrypt sertifikatų vienam domenui riba. Visos kitos yra lanksčios ir auga kartu su įrenginiu. Nuo plano priklausantys skaičiai (saugyklos dydis, naudotojai, saugyklos, Rediacc debesijos atsarginių kopijų duomenų saugykla) pateikti [kainų puslapyje](/lt/pricing).

## Paslaugos vienoje saugykloje

Saugykloje vienu metu gali veikti iki **61 paslaugos**. Kiekviena paslauga gauna savo privatų IP adresą, o saugyklos adresų bloke yra 61 vieta. Pasiekta riba paprastai rodo architektūros problemą: perkelkite pagalbinius konteinerius ir stebėjimo agentus į atskirą saugyklą arba sumažinkite nepriklausomų procesų skaičių.

## Saugyklos ir atšakos

Griežtos saugyklų viename įrenginyje ribos nėra. Lemia diskas, RAM ir CPU:

| Išteklius | Poveikis |
|---|---|
| Diskas | Kiekviena saugykla šifruojama ir laikoma duomenų talpyklos telkinyje, ir visos saugyklos turi jame tilpti |
| RAM | Kiekviena veikianti saugykla paleidžia savo Docker demoną ir konteinerius |
| CPU | Lygiagretus paleidimas, atsarginės kopijos ir atšakos laikinai padidina apkrovą |

Įrenginiuose su 32 GB RAM ir 500 GB vietos diske paprastai veikia 100 ar daugiau saugyklų. Atšakoms ribos taip pat nėra. Atšaka dalijasi nepakeistais duomenimis su šaltiniu, turi savo adresus ir Docker demoną, o diske vietos užima tik po sukūrimo įrašyti duomenys.

## Duomenų talpykla ir saugyklos dydis

Duomenų talpykla yra pastovaus dydžio telkinys, sukuriamas per įrenginio sąranką. Jis niekada nepadidėja savaime.

- Rekomenduojama ne mažiau kaip 50 GB, o daugiausia tiek, kiek telpa diske.
- [Padidinkite telkinį](/lt/docs/setup-datastore#grow-a-datastore) rankiniu būdu. Įrenginio sąrankos sukurtas telkinys didinamas neatjungus, o papildomas vietinis jam neveikiant.
- Telkiniui reikia **Linux 6.1 ar naujesnio branduolio**.

Kiekvienos saugyklos didžiausias dydis nustatomas ją kuriant, pagal numatytuosius nustatymus 10 GB. Keiskite jį rankiniu būdu komanda `rdc repo resize` arba nustatykite [automatinio dydžio politiką](/lt/docs/repositories-storage#automatic-size-policy), kad įrenginys saugyklą didintų veikiant iki aiškiai nurodytos viršutinės ribos. Automatiškai didėja tik saugyklos, telkinys niekada. Saugykla užima tik tiek, kiek įrašyta, o [`repo trim`](/lt/docs/repositories-storage#reclaim-space-with-trim) atlaisvintą vietą grąžina telkiniui. Kvotų suma gali viršyti telkinio dydį, todėl stebėkite [duomenų saugyklos būklės ataskaitą](/lt/docs/monitoring#storage-health).

## CLI

| Riba | Reikšmė |
|---|---|
| Vienu metu vykdomos `rdc` komandos vienam įrenginiui | Neribojama; kiekviena atveria savo SSH ryšį |
| Lygiagretus saugyklų paleidimas (`repo up --all`) | Pagal numatytuosius nustatymus 3, keičiama su `--concurrency` |
| `rdc` seanso trukmė | Laiko ribos nėra |

## Susiję puslapiai

- [Prievadai, maršrutai ir sertifikatai](/lt/docs/limits-networking)
- [Atsarginių kopijų ribos ir kvota](/lt/docs/limits-backups)
- [Palaikomos sistemos ir kontrolinių taškų ribos](/lt/docs/limits-platform)
- [Reikalavimai](/lt/docs/requirements)
