---
title: "Duomenų talpyklos"
description: "Parinkite šifruotas saugyklas laikančio duomenų telkinio dydį, jį padidinkite ir pasirinkite posistemę."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: lt
sourceHash: "8b5c69a747065ee2"
---

# Duomenų talpyklos

Duomenų talpykla yra įrenginio duomenų telkinys, kuriame laikomos jo šifruotos saugyklos. `rdc machine setup` pagal numatytuosius nustatymus serverio diske sukuria vietinę duomenų talpyklą. Ši posistemė tinka beveik visiems vieno įrenginio diegimams ir, be paties serverio, nieko daugiau nereikia.

## Duomenų talpyklos dydis

`rdc machine setup` parinktis `--datastore-size` priima laisvo disko dalį procentais (`95%`, numatytoji) arba absoliutų dydį, pavyzdžiui, `50G` ar `1T`. Saugyklų dydis nurodomas atskirai vykdant `repo create`, ir jos gali būti didinamos veikdamos, todėl skirti vietos su atsarga nereikia.

Laisvos vietos įrenginyje patikrinimas:

```bash
rdc machine status server-1 --system
```

## Duomenų talpyklos didinimas

Dydį keiskite neatjungę, nurodydami duomenų talpyklą, kurią išveda `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Saugyklų tomai duomenų talpykloje didinami atskirai komanda `rdc repo expand` (veikiančios) arba `rdc repo resize` (sustabdytos).

## Ceph bendrai duomenų saugyklai

Jei reikia bendros ar plečiamos duomenų saugyklos, vietoj vietinės sukurkite duomenų talpyklą išoriniame Ceph klasteryje. Tokia duomenų talpykla yra Ceph blokiniame atvaizde (RBD), ją galima perkelti tarp įrenginių, o atšakos joje daromos taip pat greitai kaip vietinėje.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Parinktis | Aprašymas |
|--------|-------------|
| `--backend <type>` | `local` (paties įrenginio diske, lieka įrenginyje) arba `rbd` (Ceph, galima perkelti tarp įrenginių) |
| `--pool <name>` | Ceph telkinys, pagal numatytuosius nustatymus `rbd` |
| `--image <name>` | RBD atvaizdo pavadinimas, pagal numatytuosius nustatymus duomenų talpyklos pavadinimas |
| `--cluster <name>` | Susieti duomenų talpyklą su Kubernetes klasteriu; tada joje laikomos tik Kubernetes saugyklos |

Konfigūracijoje saugomi tik telkinio ir atvaizdo pavadinimai. Ceph raktinės (keyrings) lieka įrenginiuose.

## Saugyklos sukūrimas nurodytoje duomenų talpykloje

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Duomenų talpyklos perkėlimas ar atsisakymas

| Užduotis | Komanda |
|------|---------|
| Parodyti būseną | `rdc datastore status <datastore>` |
| Prijungti prie kito įrenginio | `rdc datastore attach <datastore> --to <machine>` |
| Atjungti nuo įrenginio | `rdc datastore detach <datastore>` |
| Sukurti duomenų talpyklos atšaką | `rdc datastore fork <datastore> --tag <tag>` |
| Ištrinti | `rdc datastore delete <datastore>` |

## Susiję puslapiai

- [Įrenginio sąranka](/lt/docs/setup): pradžia trimis komandomis
- [Architektūra](/lt/docs/architecture): kaip skiriasi abi posistemės
- [Kubernetes](/lt/docs/kubernetes): klasteriai ir nuolatiniai tomai
- [Saugyklos](/lt/docs/repositories): saugyklų kūrimas ir dydžio keitimas
