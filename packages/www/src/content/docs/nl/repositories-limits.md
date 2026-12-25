---
title: "Resourcelimieten van repository's"
description: "Begrens het geheugen, de CPU, de schijf-I/O en het aantal processen van een repository, en geef die een RAM-volume."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: nl
sourceHash: "80b5e823cf4a4121"
---

# Resourcelimieten van repository's

Een repository heeft standaard geen limiet voor geheugen, CPU of I/O, zodat één drukke repository resources kan wegnemen van de host en van alle andere repository's daarop. Een limiet begrenst de repository als geheel: haar containers, de `up()` en `down()` van de Rediaccfile en haar RAM-volume.

## Limieten instellen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Optie | Betekenis |
|---|---|
| `--memory-max` | Maximum voor het geheugen (`10G`). Bij dat maximum wordt een van de containers van de repository door de OOM-killer gestopt, en niets buiten de repository |
| `--memory-high` | Remdrempel onder het maximum, waarboven geheugen harder wordt teruggevorderd |
| `--cpu-max` | Maximum voor de CPU in cores (`4`, `2.5`) of als percentage (`250%`) |
| `--io-max` | Maximum voor de schijf: een willekeurige combinatie van `rbps=`, `wbps=` (bytes per seconde), `riops=`, `wiops=` (bewerkingen per seconde) |
| `--pids-max` | Maximum voor het aantal processen |
| `--ram-volume` | Grootte van het RAM-volume (zie hieronder) |
| `--clear-limits` | Alle limieten en het RAM-volume verwijderen |
| `--force` | Een geheugenmaximum onder het huidige verbruik van de repository toestaan |

- De waarde `max` verwijdert één limiet, bijvoorbeeld `--memory-max max` of `--io-max wbps=max`.
- Een wijziging geldt voor de draaiende repository zonder herstart.
- Wordt het maximum bereikt, dan wordt alleen de container met het grootste proces gestopt. De andere containers en alle andere repository's blijven draaien.
- `rdc machine status` toont het geheugengebruik ten opzichte van het maximum, de OOM-kills en het RAM-volume, en noemt elke repository zonder geheugenmaximum.

## Wie limieten kan wijzigen

De containers, de Rediaccfile en de terminalsessies van de repository kunnen de limieten niet lezen en niet wijzigen. Een AI-agent die de limieten van een grand-repository wijzigt, heeft `REDIACC_ALLOW_GRAND_REPO` nodig, net als bij een padmachtiging. Voor een fork is niets nodig.

Een fork erft de limieten en het RAM-volume van zijn bovenliggende repository, dus een fork van een begrensde repository draait nooit onbegrensd.

## RAM-volume

`--ram-volume 8G` geeft de repository een RAM-schijf op `.ram` binnen haar koppelpunt. Containers koppelen een pad daarbinnen zoals elk ander pad in de repository, bijvoorbeeld `./.ram/data:/var/lib/data`.

De pagina's ervan tellen mee voor het geheugenmaximum, dus het maximum moet minstens 1 GB boven de grootte van het volume blijven. `--memory-max 10G --ram-volume 8G` wordt geaccepteerd, en `--memory-max 8G --ram-volume 8G` wordt geweigerd.

| Gebeurtenis | Wat er verloren gaat |
|---|---|
| `repo down --unmount`, geplande herstart | Alles wat `down()` niet opslaat |
| Crash, stroomuitval, ongeplande herstart | Alles sinds de laatste `down()` |
| Back-up of fork | Het volume is geen deel van de image. De `up()` van een fork herstelt wat de bovenliggende repository het laatst heeft opgeslagen |

Zolang het volume is aangekoppeld, krijgen `up()` en `down()` de variabele `REDIACC_RAM_DIR`. Het patroon: zet in `up()` opgeslagen gegevens alleen in `$REDIACC_RAM_DIR` terug als `$REDIACC_RAM_DIR/.restored` ontbreekt, en maak daarna die markering aan. Stop in `down()` de diensten en kopieer daarna de gegevens naar een map in de repository waar ze bewaard blijven.

## Uitgaand verkeer van forks

`--egress <policy>` bepaalt wat een fork op het netwerk mag bereiken: `none`, `registry`, `open` of een lijst met hosts, gescheiden door komma's. `--egress-shells bound|exempt` bepaalt of terminal- en VS Code-shells dat beleid volgen.

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Opslag en grootte](/nl/docs/repositories-storage)
- [Diensten](/nl/docs/services)
