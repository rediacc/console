---
title: "Kiszolgálóreferencia: parancsok"
description: "Az rdc parancsai az adattárakhoz, a compose-hoz, a démonokhoz, a proxyhoz, az állapothoz, az ellenőrzőpontokhoz és a karbantartáshoz a kiszolgálón, valamint a néhány magán a kiszolgálón futtatott parancs."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: hu
sourceHash: "7cddf6671a5237c9"
---

# Kiszolgálóreferencia: parancsok

Minden kiszolgálófeladathoz van egy `rdc` parancs, amely a munkaállomásról fut, kezeli a hitelesítő adatokat, és megkeresi a gépet. Néhány parancs magán a kiszolgálón fut, egy Rediaccfile-ban vagy az `rdc term connect` paranccsal megnyitott root shellben. Bármely parancs összes kapcsolóját a `--help` mutatja. A munkafolyamatokról lásd: [Kiszolgálóreferencia](/hu/docs/server-reference).

## Adattárak

| Feladat | Parancs |
|---|---|
| Listázás | `rdc repo list -m server-1` |
| Részletek | `rdc repo status my-app` |
| Létrehozás | `rdc repo create my-app -m server-1 --size 2G` |
| Indítás (csatolás, majd `up()`) | `rdc repo up my-app` |
| Leállítás (`down()`) | `rdc repo down my-app` |
| Fork (mérettől függetlenül másodpercek alatt kész) | `rdc repo fork my-app --tag {tag}` |
| Növelés futás közben | `rdc repo expand my-app --size 4G` |
| Törlés minden adattal együtt | `rdc repo delete my-app` |

## Compose és Docker

A Rediaccfile-on belül az `up()` és a `down()` a `renet compose` paranccsal, a kiszolgálón futó Rediacc-ügynök parancsával indítja és állítja le a szolgáltatásokat:

```bash
renet compose -- up -d
renet compose -- down
```

A munkaállomásról az `rdc` paranccsal olvashat naplókat, és futtathat parancsokat egy konténerben:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

A compose parancsot abból a könyvtárból futtassa, amelyben a `docker-compose.yml` található.

## Állapot

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Démonok

Minden adattárnak saját Docker-démonja van, amely az adattárral együtt indul el és áll le:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

A kiszolgálón a `sudo renet proxy status`, a `sudo renet proxy routes` és a `sudo renet proxy health` a proxyról, az útvonalairól és azok állapotáról ad jelentést. Az útvonalak a konténercímkékből származnak. Lásd: [Hálózatkezelés](/hu/docs/networking).

## Ellenőrzőpontok

Az ellenőrzőpont elmenti a futó konténerek állapotát, így a fork vagy a visszaállítás onnan folytathatja őket, ahol tartottak. Forkolás közben így rögzíthet egyet:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

A fork az első `rdc repo up` futtatásakor folytatja az elmentett folyamatokat. A memóriakép csak akkor kerül vissza, ha az elkészítése óta semmi sem futott a lemezen. Egyébként az alkalmazás a saját lemezéről indul, és az rdc ezt jelzi. Lásd: [Az élő átköltöztetés szabályai](/hu/docs/rules-of-rediacc-criu).

## Biztonsági mentések

Használja az `rdc backup snapshot`, valamint az `rdc repo push` vagy az `rdc repo pull` parancsot. Ezek kezelik a hitelesítő adatokat, és megkeresik a gépet. Lásd: [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore).

## Karbantartás

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Fájlrendszer-sandbox

Az `rdc term connect my-app` vagy az `rdc vscode connect my-app` paranccsal egy adattárba nyitott shell-munkamenetek az adott adattár fájljaira korlátozódnak. A korlátozást a kiszolgáló alkalmazza, nincs mit beállítani.

## Hub

A `renet hub` felhasználónkénti környezeteket telepít és kezel a kiszolgálón. Lásd: [Hub](/hu/docs/hub).

## Kapcsolódó oldalak

- [Kiszolgálóreferencia](/hu/docs/server-reference)
- [Kiszolgálóreferencia: tárhely](/hu/docs/server-reference-storage)
- [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent)
