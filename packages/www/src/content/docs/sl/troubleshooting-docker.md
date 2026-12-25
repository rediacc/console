---
title: "Odpravljanje težav: Docker"
description: "Odpravite težave z vsebniki na napačnem demonu Docker, vsebniki brez omrežja in demonom repozitorija, ki po nadgradnji agenta Rediacc ne deluje."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: sl
sourceHash: "baaa161ad9ff5978"
---

# Odpravljanje težav: Docker

Vsak repozitorij ima svoj demon Docker, izoliran od gostitelja in drugih repozitorijev. Večina presenečenj pri uporabi orodja Docker nastane, ker ukaz doseže napačen demon, ali zaradi te izolacije.

## Ukazi Docker uporabljajo napačen demon

Vsak repozitorij ima svoj demon Docker. Ukaze Docker zaganjajte prek lupine repozitorija, ki izbere pravi demon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Vsebniki, ki se pojavijo v gostiteljevem okolju Docker, običajno nastanejo zaradi `sudo docker` v datoteki Rediaccfile. `sudo` zavrže okolje, ki izbere demon repozitorija, in Rediacc klic blokira. Odstranite `sudo`: funkcije v datoteki Rediaccfile že tečejo s pravicami, ki jih potrebujejo.

## Ni omrežja znotraj `docker run`

Vsebnik, zagnan z navadnim `docker run` v lupini repozitorija, nima usmerljivega omrežja, zato `apt update`, `pip install` in `curl` ne uspejo pri DNS. To je namerno: repozitoriji so izolirani drug od drugega, storitve, zagnane z `renet compose`, pa dobijo svoje naslove. Enkratnemu vsebniku dodajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Za produkcijske storitve uporabite datoteko Rediaccfile ([Storitve](/sl/docs/services)).

## Demon po nadgradnji agenta Rediacc ne deluje

Konfiguracija Docker repozitorija se ob vsakem zagonu zgradi na novo, zato selitev ni potrebna. Demone repozitorijev znova zaženite z nameščeno različico, po en repozitorij naenkrat. S tem se znova zaženejo vsebniki vsakega repozitorija:

```bash
rdc machine restart-services server-1 --include-docker
```

Če en repozitorij še vedno ne deluje, ga ustavite in zaženite, nato preberite ugotovitve stroja:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Povezane strani

- [Odpravljanje težav](/sl/docs/troubleshooting)
- [Storitve](/sl/docs/services)
