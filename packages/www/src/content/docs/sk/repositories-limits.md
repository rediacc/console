---
title: "Limity zdrojov repozitára"
description: "Obmedzte pamäť, CPU, diskové I/O a počet procesov repozitára a pridajte mu zväzok v RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sk
sourceHash: "80b5e823cf4a4121"
---

# Limity zdrojov repozitára

Repozitár predvolene nemá žiadny limit pamäte, CPU ani I/O, takže jeden vyťažený repozitár môže uberať zdroje hostiteľovi aj všetkým ostatným repozitárom na ňom. Limit obmedzuje repozitár ako celok: jeho kontajnery, funkcie `up()` a `down()` v súbore Rediaccfile a jeho zväzok v RAM.

## Nastavenie limitov

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Prepínač | Význam |
|---|---|
| `--memory-max` | Strop pamäte (`10G`). Pri dosiahnutí stropu sa jeden z kontajnerov repozitára ukončí pre nedostatok pamäte (OOM) a nič mimo repozitára sa neukončí |
| `--memory-high` | Bod spomaľovania pod stropom, nad ktorým sa pamäť uvoľňuje dôraznejšie |
| `--cpu-max` | Strop CPU v jadrách (`4`, `2.5`) alebo v percentách (`250%`) |
| `--io-max` | Strop pre disk: ľubovoľná podmnožina `rbps=`, `wbps=` (bajty za sekundu), `riops=`, `wiops=` (operácie za sekundu) |
| `--pids-max` | Strop počtu procesov |
| `--ram-volume` | Veľkosť zväzku v RAM (pozrite nižšie) |
| `--clear-limits` | Odstráni všetky limity aj zväzok v RAM |
| `--force` | Povolí strop pamäte pod aktuálnou spotrebou repozitára |

- Hodnota `max` odstráni jeden limit, napríklad `--memory-max max` alebo `--io-max wbps=max`.
- Zmena sa prejaví na bežiacom repozitári bez reštartu.
- Pri dosiahnutí stropu sa ukončí iba kontajner s najväčším procesom. Ostatné kontajnery a všetky ostatné repozitáre bežia ďalej.
- `rdc machine status` zobrazuje využitie pamäte voči stropu, ukončenia pre OOM a zväzok v RAM a menuje každý repozitár bez stropu pamäte.

## Kto môže meniť limity

Kontajnery repozitára, súbor Rediaccfile ani terminálové relácie nemôžu jeho limity čítať ani meniť. AI agent, ktorý mení limity hlavného (grand) repozitára, potrebuje `REDIACC_ALLOW_GRAND_REPO`, rovnako ako pri povolení cesty. Pri forku netreba nič.

Fork dedí limity a zväzok v RAM od rodiča, takže fork obmedzeného repozitára nikdy nebeží bez stropu.

## Zväzok v RAM

`--ram-volume 8G` pridá repozitáru disk v RAM v priečinku `.ram` vnútri jeho bodu pripojenia. Kontajnery pripájajú cestu v ňom rovnako ako ktorúkoľvek inú cestu repozitára, napríklad `./.ram/data:/var/lib/data`.

Jeho stránky sa počítajú do stropu pamäte, preto musí byť strop aspoň o 1 GB väčší ako zväzok. `--memory-max 10G --ram-volume 8G` sa prijme a `--memory-max 8G --ram-volume 8G` sa odmietne.

| Udalosť | Čo sa stratí |
|---|---|
| `repo down --unmount`, plánovaný reštart | Všetko, čo `down()` neuloží |
| Pád, výpadok napájania, neplánovaný reštart | Všetko od posledného `down()` |
| Záloha alebo fork | Zväzok nie je súčasťou obrazu. Funkcia `up()` forku obnovuje z posledného uloženia rodiča |

Kým je zväzok pripojený, `up()` a `down()` dostávajú `REDIACC_RAM_DIR`. Postup: v `up()` obnovte uložené údaje do `$REDIACC_RAM_DIR` iba vtedy, keď chýba `$REDIACC_RAM_DIR/.restored`, a potom túto značku vytvorte. V `down()` zastavte služby a potom skopírujte údaje do priečinka na uloženie v repozitári.

## Odchádzajúca prevádzka forku

`--egress <policy>` určuje, kam sa fork môže v sieti dostať: `none`, `registry`, `open` alebo zoznam hostiteľov oddelených čiarkami. `--egress-shells bound|exempt` určuje, či sa touto politikou riadia aj shelly terminálu a VS Code.

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Úložisko a veľkosť repozitára](/sk/docs/repositories-storage)
- [Služby](/sk/docs/services)
