---
title: Duomenų saugojimas ir šifravimas
description: Kaip saugyklų duomenys diske šifruojami raktu, laikomu kliento konfigūracijoje, du duomenų talpyklos posistemiai ir Kubernetes saugyklos
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: lt
sourceHash: "f5d9b49f65289ae0"
---

# Duomenų saugojimas ir šifravimas

Abiejuose saugojimo posistemiuose kiekvienos saugyklos duomenys diske šifruojami atskiru raktu, o raktas laikomas kliento konfigūracijoje. Saugyklos laikomos kiekvieno įrenginio duomenų talpykloje. Šiame puslapyje aprašoma, ką apsaugo šifravimas, du duomenų talpyklos posistemiai ir Kubernetes saugyklos. Apie bendrą sandarą žr. [Architektūra](/lt/docs/architecture).

Saugyklos laikomos serverio duomenų talpykloje (pagal numatytuosius nustatymus `/mnt/rediacc`). Kiekviena saugykla:

1. Turi atsitiktinai sugeneruotą slaptafrazę, vadinamą disko raktu.
2. Šifruojama visa: programos duomenys, Docker atvaizdai ir tomai.
3. Atrakinta tik tol, kol prijungta, ir tik su savo disko raktu.

Disko raktas laikomas CLI konfigūracijoje ir **niekada** serveryje, todėl, kol programa sustabdyta ir užrakinta, be jo duomenų neperskaitys niekas, net tas, kas serveryje turi root teises ar diskų kopiją. Kol programa veikia, root teises serveryje turintis asmuo tai gali. Įjungus automatinį paleidimą, serveryje lieka antrinis raktas, kad saugykla prisijungtų įkeliant sistemą. Žr. [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart).

## Saugojimo posistemiai

Posistemis pasirenkamas vieną kartą, kuriant duomenų talpyklą.

| Posistemis | Kur laikomi duomenys | Atšakos |
|---|---|---|
| **Local** (numatytasis) | Duomenų talpykla paties įrenginio diske | Paruošiamos per kelias sekundes nepriklausomai nuo dydžio, papildomos vietos diske prireikia tik atšakai keičiantis |
| **Ceph RBD** | Atvaizdas išoriniame Ceph klasteryje | Tas pats, o visą duomenų talpyklą galima atšakoti iš karto komanda `rdc datastore fork` |

Abu posistemiai pateikia tą patį saugyklų modelį, todėl `repo` komandos, atsarginės kopijos ir atšakos veikia vienodai. Naudojant Ceph, nuomininkai Ceph klasterio viduje izoliuoti vienas nuo kito. Abiejuose posistemiuose kiekviena saugykla šifruojama savo raktu. Po jomis esantis Ceph tomas antrą kartą nešifruojamas. Kaip inicijuoti kiekvieną posistemį, žr. [Įrenginio sąranka](/lt/docs/setup), o duomenų talpyklos komandas žr. [Serverio žinynas](/lt/docs/server-reference).

## Kubernetes saugyklos

Įrenginyje gali veikti ir **klasteriai**. Klasteris yra išorinis vienetas, o Kubernetes saugykla yra vardų sritis (namespace) jo viduje.

- Klasteris, įskaitant jo būseną ir duomenis, atšakojamas ir perkeliamas kaip vienas vienetas.
- Kubernetes saugykla yra vardų sritis `<repo>` ir jos tomai. Kiekvienos saugyklos nuolatiniai tomai atšakojami nepriklausomai nuo kitų.
- `KUBECONFIG` įterpiamas taip pat, kaip `DOCKER_HOST` Docker saugykloms.

`rdc cluster fork` klonuoja visą klasterį su duomenimis, o `rdc cluster migrate` perkelia jį į kitą įrenginį toje pačioje Ceph duomenų saugykloje su trumpu perjungimu. Modelį, komandas ir išmatuotus perjungimo laikus žr. [Kubernetes](/lt/docs/kubernetes).

## Susiję puslapiai

- [Architektūra](/lt/docs/architecture)
- [Įrenginio sąranka](/lt/docs/setup)
- [Kubernetes](/lt/docs/kubernetes)
