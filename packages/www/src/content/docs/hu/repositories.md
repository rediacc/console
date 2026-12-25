---
title: "Adattárak"
description: "Titkosított adattárak létrehozása, csatolása, listázása, forkolása és törlése távoli gépeken."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: hu
sourceHash: "25834c9293c1dd8c"
---

# Adattárak

Az adattár egy távoli gépen lévő titkosított, elkülönített egység, saját kulccsal, amelyet az ügyfél konfigurációja őriz. Csatolás után elkülönített fájlrendszert ad az alkalmazás adatainak, a gazdagépétől független, dedikált Docker-démont, és egy privát hálózati tartományt, amelyben minden szolgáltatásnak saját címe van.

## Adattár létrehozása

```bash
rdc repo create my-app -m server-1 --size 10G
```

A `-m, --machine` és a `--size` (például `5G` vagy `50G`) kötelező. A parancs létrehozza az adattár értékeit, többek között:

- **Adattár GUID**: az adattárat azonosítja a gépen.
- **Lemezkulcs**: a jelmondat, amely megnyitja az adattár lemezét és mentéseit. Az ügyfél konfigurációja őrzi, a `credential` mezőben, a gépen nem tárolódik.

> **Tárolja biztonságosan a lemezkulcsot.** Ha a lemezkulcs elvész, az adatok nem állíthatók helyre.

## Csatolás és leválasztás

A csatolás a telepítés része: az `rdc repo up` visszafejti és csatolja az adattárat, majd lefuttatja a Rediaccfile fájlját. Külön csatolóparancs nincs.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Az `rdc repo down --checkpoint` a leválasztás előtt elmenti a `rediacc.checkpoint=true` címkéjű konténerek futási állapotát. Az indításról és leállításról lásd a [Szolgáltatások](/hu/docs/services) oldalt.

## Állapot ellenőrzése és listázás

```bash
rdc repo status my-app
rdc repo list -m server-1
```

A lista egy `Type` oszlopot mutat:

| Típus | Jelentés |
|---|---|
| `grand` | Legfelső szintű adattár |
| `fork` | Egy másik adattár forkja |
| `unknown` | A CLI nem tudja besorolni az adattárat, általában egy megszakadt művelet maradványa |

Az ismeretlen bejegyzéseket az [`rdc machine prune --prune-unknown`](/hu/docs/pruning#delete-unknown-images-with---prune-unknown) paranccsal takaríthatja el.

## Fork

A fork egy új, független adattár saját GUID-dal és saját hálózati tartománnyal. A változatlan adatokat megosztja a szülőjével, ezért mérettől függetlenül másodpercek alatt elkészül, és csak a változásokkal arányosan foglal további lemezterületet.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- A fork a szülő lemezkulcsával és adataival indul, beleértve a fájlokban tárolt hitelesítő adatokat. Lásd [Amit a Rediacc nem különít el](/hu/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- A titkok, a GPU-engedélyek és a jogosultsági engedélyek nem másolódnak át. A fork ezek nélkül indul. Lásd [Titkok](/hu/docs/repositories-secrets).
- A `--no-wait` visszatér, amint a konténerek elindultak. A folyamatot az `rdc machine status <machine> --containers` paranccsal követheti.

A forkok git commitokhoz hasonló rögzítéséről, elnevezéséről és egyesítéséről lásd a [Git-szerű elágaztatás](/hu/docs/repo-branching) oldalt.

## Tulajdonjog javítása

A munkaállomásról feltöltött fájlok megőrzik a helyi felhasználó tulajdonjogát. Adja át őket az egységes `rediacc` felhasználónak:

```bash
rdc repo admin ownership my-app
```

Az `--uid <uid>` más tulajdonost állít be. A `--root-owned` a root tulajdonú fájlokat adja át ennek a tulajdonosnak; a `--dry-run` előnézetet ad, az `--undo` visszaállítja. Hogy mikor érdemes használni, azt az [Átállási útmutató](/hu/docs/migration) mutatja be.

## Ellenőrzés és sablon alkalmazása

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

A `validate` a fájlrendszer épségét ellenőrzi. A `template list` az elérhető sablonokat mutatja.

## Törlés

```bash
rdc repo delete my-app
```

A törlés megsemmisíti az adattárat és az adatait, és nem vonható vissza. A fork konfigurációs bejegyzése archiválódik, és az `rdc repo admin archive restore` paranccsal visszaállítható. Legfelső szintű adattárnál az `--archive-config` a bejegyzést is archiválja. A `--dry-run` előnézetet ad, a `--purge-backups` hatására pedig a felhőben lévő biztonsági mentései a [törlési késleltetés](/hu/docs/backup-restore-retention#delayed-destruction) után (alapértelmezés szerint 7 nap) törlődnek, ahelyett hogy megvárná a lejáratukat.

## Kapcsolódó oldalak

- [Tárhely és méretezés](/hu/docs/repositories-storage): átméretezés, trimmelés és automatikus növekedés
- [Erőforráskorlátok](/hu/docs/repositories-limits): memória, CPU, I/O és RAM-kötet
- [Titkok](/hu/docs/repositories-secrets): telepítéskori hitelesítő adatok
- [Adattár átköltöztetése](/hu/docs/repositories-migrate): élő átköltöztetés és takarítás
- [Szolgáltatások](/hu/docs/services)
