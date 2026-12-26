---
title: "Pravice in zmožnosti"
description: "Kaj smejo funkcije v Rediaccfile, kako operater dodeli več in katere oznake zmožnosti lahko zahtevajo vsebniki."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: sl
sourceHash: "cdaecf96720e54a1"
---

# Pravice in zmožnosti

`up()` in `down()` tečeta kot univerzalni uporabnik (`rediacc`), ne kot root, v peskovniku, ki omejuje, kje lahko bereta in pišeta. Okolje je pripravljeno za funkcijo: spremenljivke, navedene v [Storitvah](/sl/docs/services), vrednosti `REDIACC_SECRET_*` repozitorija in minimalni `PATH`. `sudo` ni na voljo v nobenem primeru. Stroj, katerega jedro ne podpira peskovnika, `up()` in `down()` zavrne, namesto da bi ju izvedel neomejeno.

## Kaj ne uspe in kako to popravite

Kadar vrstica potrebuje več od privzetega, ne uspe z napako peskovnika. Dnevnik in CLI izpišeta ustrezno vrstico Rediaccfile skupaj z ukazom za dodelitev.

| Kaj naredi Rediaccfile | Kaj vidi | Popravek |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Odstranite `sudo`. Korak ne potrebuje pravic root ali pa potrebuje dodelitev |
| `chown` ali `rm -rf` mape, ki je last vsebnika | `Operation not permitted` | Korak izvedite v enkratnem vsebniku kot root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Zapiše `.env` ali druge datoteke v priklopu | Deluje, datoteke so last univerzalnega uporabnika | Brez |
| Bere zaščiteno sistemsko pot ali bločno napravo | `Permission denied` | Operaterja prosite za dodelitev poti |
| Neposredno bere datotečno skrivnost | `Permission denied` | Uporabite compose `secrets:` ali skrivnost v načinu env |
| `nvidia-smi` brez dodelitve naprave | Naprave ni | Dodelite napravo, glejte [GPU](/sl/docs/gpu) |
| `sysctl -w` | `Permission denied` | Vrednost na stroju enkrat nastavite kot skrbnik |

## Dodelitev več dostopa

Dostop lahko dodeli samo operater, in to zunaj repozitorija:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` doda eno pot, samo za branje, razen če dodate `:rw`. Stroj zavrne pot, ki sega v drug repozitorij, shrambo podatkov ali lastno konfiguracijo Rediacc.
- `--root` izvaja funkcije kot root in jim pravic ne odvzame. Hladno varnostno kopiranje tak repozitorij zavrne.
- Agent ne more dodeliti `--root`, razen če je operater nastavil `REDIACC_ALLOW_GRAND_REPO`, preden se je agent zagnal.
- Fork začne brez dodelitev.

## Deklarirajte, kaj Rediaccfile potrebuje

Vrstica s komentarjem navede zahtevo. To je samo prošnja in ne dodeli ničesar:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` deklaracijo primerja z dodelitvami. Če katera manjka, je `up()` zavrnjen, preden se izvede katera koli vrstica, sporočilo pa izpiše točen ukaz za dodelitev. `down()` tega nikoli ne preverja, zato urejen komentar operaterju ne more preprečiti ukaza `repo down`. `machine converge` tak repozitorij preskoči kot `needs_lifecycle_grant`.

## Oznake zmožnosti

Vsebniki se zaženejo z minimalnim naborom zmožnosti Linux. Storitev zahteva več z oznako compose:

| Oznaka | Dodeli | Uporaba |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Kontrolne točke in obnovitev s CRIU. Možnost `--checkpoint` v tej različici ni sprejeta. Glejte [Pravila za selitev v živo](/sl/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` in `/dev/net/tun` | Odjemalec WireGuard v vsebniku |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Vsaka storitev uporablja omrežje gostitelja, zato tunel WireGuard omejite na omrežni imenski prostor znotraj vsebnika, da ne spremeni usmerjanja gostitelja. Možnosti, kot so `privileged: true`, `pid: host` in `ipc: host`, so zavrnjene ne glede na oznake, demon Docker repozitorija pa nanje odgovori s `403`.

## Povezane strani

- [Storitve](/sl/docs/services)
- [GPU](/sl/docs/gpu)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
