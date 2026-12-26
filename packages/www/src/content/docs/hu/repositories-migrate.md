---
title: "Adattár átköltöztetése"
description: "Költöztessen át egy adattárat másik gépre rövid leállással, és takarítsa el a sikertelen műveletek után maradt elemeket."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: hu
sourceHash: "43077971f9f377e3"
---

# Adattár átköltöztetése

Az `rdc repo migrate` egy adattárat költöztet át egyik gépről a másikra. Az első másolat az alkalmazás futása közben készül. Ezután az alkalmazás leáll, átkerülnek az első másolat óta történt változások, majd az alkalmazás elindul az új gépen. A leállás az alkalmazás lekapcsolása, ez az utolsó másolat és az indulás az új gépen együtt, ami általában néhány másodperctől néhány percig tart.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Hogyan zajlik az átköltöztetés

1. **Előmásolás.** Az adatok átvitele közben az adattár tovább fut a forráson.
2. **Átállás.** Az adattár leáll a forráson, egy végső menet szinkronizálja a maradék változásokat, majd az adattár elindul a célon.
3. **Átirányítás.** Az útválasztás az új gépre mutat, és a DNS frissül, hacsak nem adta meg a `--skip-dns` kapcsolót.

Alapértelmezés szerint a sikeres költöztetés után a forrás lemezképei törlődnek. A megtartásukhoz adja meg a `--keep-source` kapcsolót.

![Adattár élő átköltöztetése](/img/repo-migrate-flow.svg)

## Kapcsolók

| Kapcsoló | Leírás |
|---|---|
| `--to <place>` | Célgép vagy célfürt |
| `--provision <provider>` | Először kiépíti a célt egy felhőszolgáltatónál, például `hetzner` vagy `linode` |
| `--checkpoint` | A parancs egyelőre nem fogadja el. Az alkalmazás a célgépen a saját lemezéről, újonnan indul |
| `--bwlimit <limit>` | Átviteli korlát, például `12.5M`, `12Mi` vagy `100Mbps` |
| `--skip-dns` | A DNS-rekordok változatlanok maradnak |
| `--keep-source` | Sikeres költöztetés után megtartja a forrás lemezképeit |
| `--delta-base <guid>`, `--strategy <strategy>` | Az átállási delta haladó vezérlése. Lásd: [delta-átvitel](/hu/docs/repo-branching-delta) |

## Push vagy migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Művelet | Másolás | Áthelyezés |
| A forrás utána | Változatlan | Törlődik, hacsak nincs `--keep-source` |
| Leállás | Nincs | Rövid átállás |
| DNS-frissítés | Nincs | Van, hacsak nincs `--skip-dns` |
| Jellemző felhasználás | Biztonsági mentés, tesztklón | Gépcsere |

## A maradványok eltakarítása

Adattárak törlése vagy sikertelen műveletek utáni helyreállítás után árva csatolási könyvtárak és zárfájlok maradhatnak. Nézze meg az előnézetet, majd törölje őket:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Csak azok az erőforrások törlődnek, amelyekhez nem tartozik adattár-lemezkép, a nem üres csatolási könyvtárak pedig soha. Az összes lehetőséget lásd: [Takarítás](/hu/docs/pruning).

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Élő átköltöztetés (oktatóanyag)](/hu/docs/tutorial-live-migration)
- [Átállási útmutató](/hu/docs/migration)
