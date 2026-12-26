---
title: "Felhős kiszolgálók létrehozása"
description: "Hozzon létre és töröljön kiszolgálókat egy felhőszolgáltatónál az rdc CLI-ből, beállítással és proxykonfigurációval együtt."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: hu
sourceHash: "c11ae943b94e8040"
---

# Felhős kiszolgálók létrehozása

Ahelyett, hogy kézzel hozna létre kiszolgálót, regisztráljon egyszer egy felhőszolgáltatót, és az `rdc machine provision` létrehozza a virtuális gépet, regisztrálja és beállítja. A létrehozás az [OpenTofu](https://opentofu.org/) segítségével történik, amelyet a munkaállomásra telepíteni kell.

## Előkészítés

1. Telepítse az OpenTofu eszközt az [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/) oldalról.
2. Regisztráljon egy SSH-kulcsot a konfigurációban, hogy az új kiszolgálók megbízzanak benne:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportálja a szolgáltató API-tokenjét egy környezeti változóba. A tokent soha nem adja át a parancssorban.

## Szolgáltató hozzáadása

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Kapcsoló | Leírás |
|--------|-------------|
| `--provider <source>` | Ismert szolgáltató, például `linode/linode` vagy `hetznercloud/hcloud`. Csak néhányat teszteltünk. Az AWS, az Azure és a Google Cloud beállításait még nem teszteltük |
| `--source <source>` | Egyéni szolgáltató OpenTofu forrása, a leképezéshez `--resource`, `--ipv4-output` és `--ssh-key-attr` kapcsolókkal |
| `--token-env <var>` | Az API-tokent tartalmazó környezeti változó |
| `--region <region>`, `--type <type>`, `--image <image>` | Az új gépek alapértelmezései |
| `--ssh-user <user>` | SSH-felhasználó, alapértelmezés szerint `root` |

A `--provider` és a `--source` közül az egyik kötelező. Az `rdc provider list` a regisztrált szolgáltatókat mutatja, az `rdc provider remove <name>` pedig töröl egyet.

## Gép létrehozása

```bash
rdc machine provision prod-2 --provider my-linode
```

A parancs:

1. Létrehozza a virtuális gépet.
2. Megvárja, amíg az SSH elérhető lesz.
3. Regisztrálja a gépet a konfigurációban.
4. Telepíti a Rediacc-ügynököt és a függőségeit.
5. Beállítja a proxyt és a DNS-t, az alapdomaint a testvérgépekről veszi át, hacsak nem adja meg a `--base-domain` kapcsolót.

A `--region`, a `--type` és az `--image` egy gépre felülírja a szolgáltató alapértelmezéseit. A `--no-infra` kihagyja a proxy és a DNS lépést, a `--debug` pedig részletes kimenetet ad.

## Gép törlése

```bash
rdc machine deprovision prod-2
```

A parancs megsemmisíti a virtuális gépet, és eltávolítja a konfigurációból. Megerősítést kér, hacsak nem adja meg a `--force` kapcsolót, és csak a `machine provision` paranccsal létrehozott gépeknél működik. Az `--archive-repos` archiválja a gépen elhelyezett adattárak konfigurációs bejegyzéseit, a hitelesítő adatok megmaradnak és visszaállíthatók.

A parancs először felsorolja a gépen lévő adattárakat. A rendszer elutasítja, a `--force` kapcsolóval is, ha valamelyiket az aktuális konfiguráció nem nevezi meg, vagy ha a lista nem olvasható, mert egy másik konfiguráció adattára elveszne. A már nem létező vagy nem válaszoló gépet az `rdc machine remove prod-2` paranccsal veheti ki a konfigurációból. Ez a parancs semmit sem semmisít meg. A még létező kiszolgálót ezután törölje a szolgáltatónál.

## Kapcsolódó oldalak

- [Gép beállítása](/hu/docs/setup) kézzel létrehozott kiszolgálókhoz
- [Nyilvános forgalom beállítása](/hu/docs/setup-infrastructure) a proxy és a DNS lépéshez
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore) az adattárak védelméhez a gép törlése előtt
