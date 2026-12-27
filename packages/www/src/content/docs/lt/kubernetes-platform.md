---
title: "Kubernetes platforma"
description: "Rediacc klasterių duomenų saugykla, palaikomos distribucijos, atvaizdų registras, paslaugų URL ir kartu pateikiama trečiųjų šalių programinė įranga."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: lt
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes platforma

Šiame puslapyje aprašyta, ką Rediacc klasteris suteikia darbo krūviams: duomenų saugyklą, Kubernetes distribuciją, atvaizdų atsisiuntimą ir paslaugų URL. Komandas rasite puslapiuose [Kubernetes](/lt/docs/kubernetes) ir [Kubernetes klasteriai](/lt/docs/kubernetes-clusters).

## Duomenų saugykla

Kiekvienos saugyklos nuolatiniai tomai atšakojami nepriklausomai nuo kitų, o atšaka dalijasi nepakeistais duomenimis su šaltiniu, todėl paruošiama per kelias sekundes. Yra dvi posistemės:

- **Ceph.** Tomai yra Ceph blokiniai atvaizdai. Rediacc sukuria Ceph telkinį už Kubernetes ribų, o kiekvienas klasteris ir kiekviena atšaka izoliacijai gauna savo vardų sritį. Ceph gali naudoti ir paprastos Docker saugyklos.
- **Vietinė.** Be Ceph kiekvienas tomas laikomas įrenginio duomenų talpykloje.

Duomenų talpyklos komandas rasite puslapyje [Serverio žinynas: duomenų saugykla](/lt/docs/server-reference-storage).

## Distribucija

| Distribucija | Būsena |
|---|---|
| k3s | Numatytoji, Rediacc ją įtraukia ir įdiegia. Kartu pateikiami Traefik ir apkrovos skirstytuvas išjungti, vietoj jų naudojamas Rediacc tarpinis serveris (proxy). |
| Išorinė | Pateikite savo kubeconfig. Būklės patikros ir prieiga per kubeconfig veikia, o gyvavimo ciklo komandos praneša, kad netaikomos. |

Klasterio atšakojimas ir perkėlimas su aiškia klaida atsisako veikti distribucijoje, kuri negali įtraukti savo būsenos.

## Atvaizdų registras

Neprivalomas tarpinis podėlis (pull-through cache) valdymo mazguose padeda išvengti pirminių registrų užklausų dažnio ribų ir atmestų atsisiuntimų. Jis kaupia docker.io, ghcr.io ir quay.io atvaizdus. Lygiaverčių mazgų veidrodis leidžia mazgams dalytis jau atsisiųstais atvaizdais, jis įjungiamas su `rdc cluster create --embedded-registry`. Registras yra tik podėlis, o atšakos ir perkėlimai perkelia klasterio jau turimus atvaizdus.

## Paslaugų URL

Kubernetes saugyklų URL adresuose kairiausia žyma yra vardų sritis, o antroji klasteris:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Su Cloudflare žetonu visam klasteriui pakanka vieno pakaitos (wildcard) sertifikato ir vieno DNS įrašo. Vardų sritys ir atšakos paveldi pirminės saugyklos pakaitos (wildcard) sertifikatą ir DNS įrašą, todėl atšakų URL veikia iš karto. Be žetono kiekvienas adresas gauna [atskirą sertifikatą](/lt/docs/networking-tls). Maršrutizatorius aptinka paslaugas su `rediacc.*` anotacijomis, kurios Kubernetes atitinka Docker žymas. Žr. [Tinklas](/lt/docs/networking).

## Trečiųjų šalių programinė įranga

Rediacc pateikia kelias trečiųjų šalių vykdomąsias programas, tarp jų k3s. Išveskite jų versijas, licencijas ir šaltinio kodo adresus:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Susiję puslapiai

- [Kubernetes](/lt/docs/kubernetes)
- [Kubernetes klasteriai](/lt/docs/kubernetes-clusters)
- [Architektūra](/lt/docs/architecture)
