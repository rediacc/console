---
title: "Jogosultságok és capabilityk"
description: "Mit tehetnek a Rediaccfile függvényei, hogyan adhat az üzemeltető többet, és mely capability-címkéket kérhetik a konténerek."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: hu
sourceHash: "cdaecf96720e54a1"
---

# Jogosultságok és capabilityk

Az `up()` és a `down()` az univerzális felhasználó (`rediacc`) nevében fut, nem rootként, egy sandboxban, amely korlátozza, honnan olvashatnak és hova írhatnak. A környezetet a rendszer a függvény számára állítja össze: a [Szolgáltatások](/hu/docs/services) oldalon felsorolt változókból, az adattár `REDIACC_SECRET_*` értékeiből és egy minimális `PATH` változóból. A `sudo` egyik esetben sem érhető el. Ha egy gép kerneljéből hiányzik a sandbox, a gép visszautasítja az `up()` és a `down()` futtatását, ahelyett hogy korlátozás nélkül futtatná őket.

## Mi hiúsul meg, és hogyan javítható

Ha egy sorhoz az alapértelmezettnél több kell, a sandbox hibájával meghiúsul. A napló és a CLI kiírja a Rediaccfile megfelelő sorát az engedélyező paranccsal együtt.

| Mit tesz a Rediaccfile | Amit lát | Javítás |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Hagyja el a `sudo`-t. A lépéshez vagy nem kell root, vagy engedély kell |
| Egy konténer tulajdonában lévő könyvtáron `chown` vagy `rm -rf` | `Operation not permitted` | Futtassa a lépést egyszer használatos konténerben rootként: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| `.env` vagy más fájlokat ír a csatolt kötetbe | Működik, a fájlok az univerzális felhasználóé | Nincs teendő |
| Védett rendszerútvonalat vagy blokkeszközt olvas | `Permission denied` | Kérjen útvonal-engedélyt egy üzemeltetőtől |
| Közvetlenül olvas egy fájltitkot | `Permission denied` | Használjon compose `secrets:` bejegyzést vagy környezeti változó módú titkot |
| `nvidia-smi` eszközengedély nélkül | Az eszköz hiányzik | Engedélyezze az eszközt, lásd: [GPU-k](/hu/docs/gpu) |
| `sysctl -w` | `Permission denied` | Adminisztrátorként állítsa be egyszer a gépen |

## Több hozzáférés megadása

Hozzáférést csak az üzemeltető adhat, az adattáron kívülről:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- A `--path` egy útvonalat ad hozzá, csak olvasásra, hacsak nincs megadva a `:rw`. A gép visszautasítja azt az útvonalat, amely egy másik adattárhoz, a datastore-hoz vagy a Rediacc saját konfigurációjához vezet.
- A `--root` jogosultságcsökkentés nélkül, rootként futtatja a függvényeket. A hideg mentés visszautasítja az ilyen adattárat.
- Az ügynök nem adhat `--root` jogot, hacsak az üzemeltető az ügynök indítása előtt be nem állította a `REDIACC_ALLOW_GRAND_REPO` változót.
- A fork engedély nélkül indul.

## A Rediaccfile igényeinek megadása

Egy megjegyzéssor közli az igényt. Ez csak kérés, semmit nem engedélyez:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

Az `up()` összeveti a megadott igényeket az engedélyekkel. Ha valamelyik hiányzik, a rendszer még az első sor lefutása előtt elutasítja az `up()` futtatását, és az üzenet kiírja a pontos engedélyező parancsot. A `down()` soha nem ellenőrzi ezt, így egy módosított megjegyzés nem akadályozhatja az üzemeltető `repo down` parancsát. A `machine converge` az ilyen adattárat `needs_lifecycle_grant` állapottal kihagyja.

## Capability-címkék

A konténerek a Linux capabilityk minimális készletével indulnak. A szolgáltatás egy compose-címkével kérhet többet:

| Címke | Mit ad | Mire való |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU-ellenőrzőpont és visszaállítás. A `--checkpoint` kapcsolót ez a verzió nem fogadja el. Lásd: [Az élő átköltöztetés szabályai](/hu/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` és `/dev/net/tun` | WireGuard-kliens a konténeren belül |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Minden szolgáltatás a gazdagép hálózatát használja, ezért a WireGuard-alagutat zárja a konténeren belüli hálózati névtérbe, hogy ne módosítsa a gazdagép útválasztását. Az olyan beállításokat, mint a `privileged: true`, a `pid: host` és az `ipc: host`, a címkéktől függetlenül elutasítja a rendszer, és az adattár Docker-démona `403` hibával válaszol rájuk.

## Kapcsolódó oldalak

- [Szolgáltatások](/hu/docs/services)
- [GPU-k](/hu/docs/gpu)
- [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety)
