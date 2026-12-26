---
title: "Serverio žinynas"
description: "Kur yra saugyklų failai, kokios foninės paslaugos palaiko saugyklų veikimą ir kasdienės užduotys Rediacc serveryje."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: lt
sourceHash: "8a22892414c7dfef"
---

# Serverio žinynas

Šiame puslapyje aprašyta, ką Rediacc serveris siūlo, kai užduočiai reikia daugiau nei kasdienių `rdc` komandų: kur yra saugyklų failai, kas palaiko saugyklų veikimą ir kaip atlikti dažnas užduotis. Dauguma darbų atliekama iš darbo kompiuterio naudojant `rdc`. Apie bendrą sandarą skaitykite puslapyje [Architektūra](/lt/docs/architecture), o apie dvi Rediacc dalis puslapyje [CLI ir serverio agentas](/lt/docs/cli-and-server-agent).

## Katalogų struktūra

Duomenų talpykloje laikomos visos įrenginio saugyklos, pagal numatytuosius nustatymus kataloge `/mnt/rediacc`. Saugyklos failus galima skaityti tik kol ji prijungta, o komanda `rdc term connect my-app` atvertas apvalkalas prasideda jos viduje. Kiekviena paslauga turi savo katalogą:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker atvaizdai, tomai ir konteinerių duomenys taip pat laikomi saugyklos viduje, todėl šifruojami kartu su ja ir keliauja su ja atsarginėse kopijose bei atšakose.

## Systemd paslaugos

Rediacc agentas įrenginyje veikia kaip foninės paslaugos ir įprasto darbo metu dėmesio nereikalauja. Jos:

- Kiekvienai prijungtai saugyklai paleidžia atskirą izoliuotą Docker demoną.
- Palaiko atvirkštinio tarpinio serverio maršrutus suderintus su veikiančiais konteineriais.
- Sistemai pasileidžiant prijungia automatiškai paleidžiamas saugyklas ir kas kelias minutes iš naujo paleidžia tas, kurios nustojo veikti.

`rdc machine status server-1` jas parodo, o `rdc machine health server-1` praneša apie neveikiančią paslaugą. Po atnaujinimo `rdc machine restart-services server-1` perkelia jas į naują versiją. Žr. [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart).

## Dažnos užduotys

### Komandos vykdymas konteineryje

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Paslaugų sukūrimas iš naujo pakeitus konfigūraciją

Iš darbo kompiuterio dar kartą paleiskite `rdc repo up`:

```bash
rdc repo up my-app
```

Pakeisti konteineriai sukuriami iš naujo. Saugyklos apvalkale `renet compose -- up -d`, paleista iš katalogo, kuriame yra `docker-compose.yml`, tą patį padaro vienai paslaugai.

### Kuris demonas vykdo konteinerį

```bash
rdc machine status server-1
```

Ataskaitoje išvardyta kiekviena saugykla su jos konteineriais. `rdc repo status my-app` ją susiaurina iki vienos saugyklos.

### Saugyklos sukūrimas ir paleidimas

1. Sukurkite ją. Saugyklos pagal numatytuosius nustatymus šifruojamos:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Į saugyklą pridėkite `docker-compose.yml` ir `Rediaccfile`.
3. Paleiskite ją:

   ```bash
   rdc repo up my-app
   ```

## Patarimai

- Compose paleiskite iš katalogo, kuriame yra `docker-compose.yml`.
- Po diegimo niekada nekeiskite paslaugos adreso lizdo faile `.rediacc.json`.
- Retkarčiais paleiskite `rdc machine prune server-1 --dry-run`, kad rastumėte likusius išteklius.
- Prieš rizikingus pakeitimus padarykite momentinę atsarginę kopiją (`rdc backup snapshot`).
- Praradus saugyklos slaptažodį, prarandami jos duomenys.

## Susiję puslapiai

- [Serverio žinynas: komandos](/lt/docs/server-reference-commands)
- [Serverio žinynas: duomenų saugykla](/lt/docs/server-reference-storage)
- [Tinklas](/lt/docs/networking)
- [Hub](/lt/docs/hub)
