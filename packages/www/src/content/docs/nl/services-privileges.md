---
title: "Rechten en capabilities"
description: "Wat de functies in een Rediaccfile mogen, hoe een operator meer toestaat en welke capability-labels containers kunnen aanvragen."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: nl
sourceHash: "cdaecf96720e54a1"
---

# Rechten en capabilities

`up()` en `down()` draaien als de universele gebruiker (`rediacc`), niet als root, binnen een sandbox die beperkt waar ze mogen lezen en schrijven. De omgeving is voor de functie opgebouwd: de variabelen die in [Diensten](/nl/docs/services) staan, de `REDIACC_SECRET_*`-waarden van de repository en een minimale `PATH`. `sudo` is in geen enkel geval beschikbaar. Een machine waarvan de kernel de sandbox niet heeft, weigert `up()` en `down()` in plaats van ze zonder afscherming uit te voeren.

## Wat mislukt en hoe u het oplost

Heeft een regel meer nodig dan de standaard, dan mislukt die met de fout van de sandbox. Het logboek en de CLI tonen de bijbehorende regel van de Rediaccfile samen met de opdracht om toegang te verlenen.

| Een Rediaccfile doet | U ziet | Oplossing |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Laat `sudo` weg. De stap heeft ofwel geen root nodig, ofwel een machtiging |
| `chown` of `rm -rf` op een map die van een container is | `Operation not permitted` | Voer de stap uit in een eenmalige container als root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Schrijft `.env` of andere bestanden in de mount | Werkt, de bestanden zijn van de universele gebruiker | Geen |
| Leest een beschermd systeempad of een blokapparaat | `Permission denied` | Vraag een operator om toegang tot het pad |
| Leest rechtstreeks een geheim in bestandsvorm | `Permission denied` | Gebruik `secrets:` van compose of een geheim in env-modus |
| `nvidia-smi` zonder toegang tot het apparaat | Het apparaat ontbreekt | Verleen toegang tot het apparaat, zie [GPU's](/nl/docs/gpu) |
| `sysctl -w` | `Permission denied` | Stel het als beheerder eenmalig op de machine in |

## Meer toegang verlenen

Alleen een operator verleent toegang, van buiten de repository:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` voegt één pad toe, alleen-lezen tenzij `:rw` wordt opgegeven. De machine weigert een pad dat in een andere repository, de datastore of de eigen configuratie van Rediacc uitkomt.
- `--root` voert de functies uit als root, zonder rechten af te staan. Een koude back-up weigert zo'n repository.
- Een agent kan `--root` niet verlenen, tenzij de operator `REDIACC_ALLOW_GRAND_REPO` heeft ingesteld voordat de agent startte.
- Een fork begint zonder machtiging.

## Aangeven wat een Rediaccfile nodig heeft

Een commentaarregel geeft een vereiste aan. Het is alleen een verzoek en verleent niets:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` vergelijkt de aangegeven vereisten met de machtigingen. Ontbreekt er een, dan wordt `up()` geweigerd voordat er ook maar één regel wordt uitgevoerd, en toont de melding de exacte opdracht om toegang te verlenen. `down()` controleert dit nooit, zodat een bewerkte commentaarregel de `repo down` van een operator niet kan blokkeren. `machine converge` slaat zo'n repository over als `needs_lifecycle_grant`.

## Capability-labels

Containers starten met een minimale set Linux-capabilities. Een dienst vraagt er meer met een compose-label:

| Label | Verleent | Gebruik voor |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU-checkpoint en herstel. `--checkpoint` wordt in deze versie niet geaccepteerd. Zie [Regels voor live migratie](/nl/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` en `/dev/net/tun` | Een WireGuard-client in de container |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Elke dienst gebruikt het hostnetwerk, dus beperk een WireGuard-tunnel tot een netwerknamespace in de container, zodat die de routering van de host niet verandert. Opties zoals `privileged: true`, `pid: host` en `ipc: host` worden geweigerd, wat de labels ook zeggen, en de Docker-daemon van de repository beantwoordt ze met `403`.

## Gerelateerd

- [Diensten](/nl/docs/services)
- [GPU's](/nl/docs/gpu)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
