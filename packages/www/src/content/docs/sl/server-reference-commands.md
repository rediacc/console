---
title: "Strežniška referenca: ukazi"
description: "Ukazi rdc za repozitorije, compose, demone, posredniški strežnik, stanje, kontrolne točke in vzdrževanje na strežniku ter nekaj ukazov, ki se zaženejo na samem strežniku."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: sl
sourceHash: "7cddf6671a5237c9"
---

# Strežniška referenca: ukazi

Za vsako opravilo na strežniku obstaja ukaz `rdc`, ki se zažene z delovne postaje, poskrbi za poverilnice in določi stroj. Nekaj ukazov se zažene na samem strežniku, v datoteki Rediaccfile ali v lupini root, odprti z `rdc term connect`. Če kateri koli ukaz zaženete z `--help`, vidite vse njegove zastavice. Delovni postopki so na strani [Strežniška referenca](/sl/docs/server-reference).

## Repozitoriji

| Opravilo | Ukaz |
|---|---|
| Seznam | `rdc repo list -m server-1` |
| Podrobnosti | `rdc repo status my-app` |
| Ustvarjanje | `rdc repo create my-app -m server-1 --size 2G` |
| Zagon (priklop, nato `up()`) | `rdc repo up my-app` |
| Ustavitev (`down()`) | `rdc repo down my-app` |
| Fork (pripravljen v nekaj sekundah ne glede na velikost) | `rdc repo fork my-app --tag {tag}` |
| Povečanje med delovanjem | `rdc repo expand my-app --size 4G` |
| Brisanje z vsemi podatki | `rdc repo delete my-app` |

## Compose in Docker

V datoteki Rediaccfile `up()` in `down()` zaženeta in ustavita storitve z `renet compose`, ukazom agenta Rediacc na strežniku:

```bash
renet compose -- up -d
renet compose -- down
```

Z delovne postaje z `rdc` berite dnevnike in zaganjajte ukaze v vsebniku:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose zaženite iz mape, v kateri je `docker-compose.yml`.

## Stanje

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Demoni

Vsak repozitorij ima svoj demon Docker, ki se zažene in ustavi skupaj z repozitorijem:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Posredniški strežnik

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Na strežniku `sudo renet proxy status`, `sudo renet proxy routes` in `sudo renet proxy health` poročajo o posredniškem strežniku, njegovih poteh in njihovem stanju. Poti izhajajo iz oznak vsebnikov. Glejte [Omrežje](/sl/docs/networking).

## Kontrolne točke

Kontrolna točka shrani stanje delujočih vsebnikov, da ju fork ali obnovitev lahko nadaljujeta tam, kjer so bili. Zajamete jo med forkanjem:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork ob svojem prvem `rdc repo up` nadaljuje shranjene procese. Slika pomnilnika se obnovi samo, če se od njenega zajema na disku ni nič izvajalo. Sicer se aplikacija zažene s svojega diska in rdc to sporoči. Glejte [Pravila za selitev v živo](/sl/docs/rules-of-rediacc-criu).

## Varnostne kopije

Uporabljajte `rdc backup snapshot` in `rdc repo push` ali `rdc repo pull`. Ti poskrbijo za poverilnice in določitev stroja. Glejte [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore).

## Vzdrževanje

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Peskovnik datotečnega sistema

Seje lupine, odprte v repozitorij z `rdc term connect my-app` ali `rdc vscode connect my-app`, so omejene na datoteke tega repozitorija. Omejitev uveljavlja strežnik in je ni treba nastavljati.

## Hub

`renet hub` na strežniku namesti in upravlja okolja za posamezne uporabnike. Glejte [Hub](/sl/docs/hub).

## Povezane strani

- [Strežniška referenca](/sl/docs/server-reference)
- [Strežniška referenca: shramba](/sl/docs/server-reference-storage)
- [CLI in agent na strežniku](/sl/docs/cli-and-server-agent)
