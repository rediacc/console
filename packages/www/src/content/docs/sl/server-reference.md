---
title: "Strežniška referenca"
description: "Kje so datoteke repozitorijev, katere storitve v ozadju poskrbijo, da repozitoriji delujejo, in vsakodnevne naloge na strežniku Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: sl
sourceHash: "8a22892414c7dfef"
---

# Strežniška referenca

Ta stran opisuje, kaj ponuja strežnik Rediacc, kadar naloga potrebuje več kot vsakodnevne ukaze `rdc`: kje so datoteke repozitorijev, kaj skrbi, da repozitoriji delujejo, in kako opraviti pogoste naloge. Večino dela opravite z delovne postaje z `rdc`. Splošna zasnova je opisana na strani [Arhitektura](/sl/docs/architecture), oba dela Rediacc pa na strani [CLI in agent na strežniku](/sl/docs/cli-and-server-agent).

## Postavitev map

Shramba podatkov hrani vse repozitorije na stroju, privzeto na `/mnt/rediacc`. Datoteke repozitorija so berljive samo, dokler je priklopljen, in lupina, odprta z `rdc term connect my-app`, se začne znotraj njega. Vsaka storitev ima svojo mapo:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Slike Docker, nosilci in podatki vsebnikov so shranjeni prav tako v repozitoriju, zato so z njim šifrirani in z njim potujejo v varnostnih kopijah in forkih.

## Storitve systemd

Agent Rediacc teče na stroju kot storitve v ozadju in pri običajnem delovanju ne potrebuje pozornosti. Te storitve:

- Za vsak priklopljen repozitorij poganjajo svoj izoliran demon Docker.
- Poti povratnega posredniškega strežnika ohranjajo usklajene z delujočimi vsebniki.
- Ob zagonu stroja priklopijo repozitorije s samodejnim zagonom in vsakih nekaj minut znova zaženejo vsak tak repozitorij, ki se je ustavil.

`rdc machine status server-1` jih prikaže, `rdc machine health server-1` pa javi storitev, ki ne teče. Po nadgradnji jih `rdc machine restart-services server-1` preseli na novo različico. Glejte [Samodejni zagon](/sl/docs/services-autostart).

## Pogoste naloge

### Zagon ukaza v vsebniku

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Ponovno ustvarjanje storitev po spremembi konfiguracije

Z delovne postaje znova zaženite `rdc repo up`:

```bash
rdc repo up my-app
```

Spremenjeni vsebniki se ustvarijo na novo. V lupini repozitorija enako za eno storitev naredi `renet compose -- up -d`, zagnan iz mape z `docker-compose.yml`.

### Iskanje demona, ki poganja vsebnik

```bash
rdc machine status server-1
```

Poročilo navede vsak repozitorij z njegovimi vsebniki. `rdc repo status my-app` prikaže samo en repozitorij.

### Ustvarjanje in zagon repozitorija

1. Ustvarite ga. Repozitoriji so privzeto šifrirani:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. V repozitorij dodajte `docker-compose.yml` in `Rediaccfile`.
3. Zaženite ga:

   ```bash
   rdc repo up my-app
   ```

## Nasveti

- Ukaze compose zaganjajte iz mape, ki vsebuje `docker-compose.yml`.
- Po uvedbi nikoli ne spreminjajte reže naslova storitve v `.rediacc.json`.
- Občasno zaženite `rdc machine prune server-1 --dry-run`, da najdete ostanke virov.
- Pred tveganimi spremembami naredite posnetek stanja (`rdc backup snapshot`).
- Izguba gesla repozitorija pomeni izgubo njegovih podatkov.

## Povezane strani

- [Strežniška referenca: ukazi](/sl/docs/server-reference-commands)
- [Strežniška referenca: shramba](/sl/docs/server-reference-storage)
- [Omrežje](/sl/docs/networking)
- [Hub](/sl/docs/hub)
