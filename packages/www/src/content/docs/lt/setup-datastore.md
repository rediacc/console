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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Papildomos vietinės duomenų talpyklos, t. y. tokios, kurią išveda `rdc datastore list`, dydis keičiamas jai neveikiant. Sustabdykite jos saugyklas, atjunkite ją, pakeiskite dydį ir vėl prijunkite:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Jei dydžio keitimas nutraukiamas, dar kartą įvykdykite tą pačią komandą. Ji užbaigs tai, kas liko.

Ceph duomenų talpyklą galima tik didinti, ir ji didinama prijungta. Šią komandą įvykdykite ją laikančiame įrenginyje:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Duomenų talpyklos, kurią sukuria `rdc machine setup`, tame sąraše nėra. Padidinkite ją neatjungę, pačiame įrenginyje:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Perimti iš įrenginio, kurio nebėra | `rdc datastore attach <datastore> --to <machine> --force` |
| Atjungti nuo įrenginio | `rdc datastore detach <datastore>` |
| Sukurti duomenų talpyklos atšaką | `rdc datastore fork <datastore> --tag <tag>` |
| Ištrinti | `rdc datastore delete <datastore>` |

Ceph duomenų talpykla vienu metu priklauso tik vienam įrenginiui. `--force` atkerta senajam įrenginiui prieigą, o sugrįžęs jis duomenų talpyklos nebeliečia. Tam kiekviename duomenų talpyklą naudojančiame įrenginyje reikia naujausios versijos: kiekvieną atnaujinkite su `rdc machine setup <machine>` ir vieną kartą paleiskite iš naujo. Senesnė versija nežino, kieno yra duomenų talpykla, ir gali ją prijungti antrą kartą, o tai sunaikina duomenis. Be to, visoms savo duomenų talpykloms ji naudoja vieną Ceph ryšį, todėl atkirtus ją nuo vienos, sustoja ir kitos.

Kai joks įrenginys neįrašytas kaip savininkas, duomenų talpyklą paskutinė galėjo naudoti senesnė versija, ir vien `--force` atmetamas. `--old-machine-is-gone` pridėkite tik tada, kai tas įrenginys lieka išjungtas arba daugiau niekada nepaleis savo senos versijos. Atšakos negalima perimti iš įrenginio, kurio nebėra: sukurkite naują jos pirminės saugyklos atšaką.

Kiekvieno įrenginio Ceph raktui reikia teisių `mon 'profile rbd'` ir `osd 'profile rbd pool=<pool>'`. Su siauresniu raktu duomenų talpykla po paleidimo iš naujo lieka atjungta, o `--force` atmetamas.

## Susiję puslapiai

- [Įrenginio sąranka](/lt/docs/setup): pradžia trimis komandomis
- [Architektūra](/lt/docs/architecture): kaip skiriasi abi posistemės
- [Kubernetes](/lt/docs/kubernetes): klasteriai ir nuolatiniai tomai
- [Saugyklos](/lt/docs/repositories): saugyklų kūrimas ir dydžio keitimas
