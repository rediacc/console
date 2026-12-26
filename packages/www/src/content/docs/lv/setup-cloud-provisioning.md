---
title: "Serveru izveide mākonī"
description: "Izveidojiet un iznīciniet serverus pie mākoņa pakalpojumu sniedzēja no rdc CLI, ieskaitot iestatīšanu un starpniekservera konfigurēšanu."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: lv
sourceHash: "c11ae943b94e8040"
---

# Serveru izveide mākonī

Tā vietā, lai serveri izveidotu ar roku, vienreiz reģistrējiet mākoņa pakalpojumu sniedzēju un ļaujiet `rdc machine provision` izveidot virtuālo mašīnu, to reģistrēt un iestatīt. Izveide notiek ar [OpenTofu](https://opentofu.org/), kuram jābūt instalētam darbstacijā.

## Sagatavošanās

1. Instalējiet OpenTofu no [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Reģistrējiet konfigurācijā SSH atslēgu, lai jaunie serveri tai uzticētos:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Eksportējiet pakalpojumu sniedzēja API pilnvaru vides mainīgajā. Pilnvara nekad netiek nodota komandrindā.

## Pakalpojumu sniedzēja pievienošana

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opcija | Apraksts |
|--------|-------------|
| `--provider <source>` | Zināms sniedzējs, piemēram, `linode/linode` vai `hetznercloud/hcloud`. Pārbaudīti ir tikai daži. AWS, Azure un Google Cloud iestatījumi vēl nav pārbaudīti |
| `--source <source>` | Pielāgota sniedzēja OpenTofu avots, kopā ar `--resource`, `--ipv4-output` un `--ssh-key-attr` tā sasaistei |
| `--token-env <var>` | Vides mainīgais, kurā ir API pilnvara |
| `--region <region>`, `--type <type>`, `--image <image>` | Noklusējuma vērtības jaunām ierīcēm |
| `--ssh-user <user>` | SSH lietotājs, pēc noklusējuma `root` |

Jānorāda `--provider` vai `--source`. `rdc provider list` rāda reģistrētos sniedzējus, bet `rdc provider remove <name>` izdzēš norādīto.

## Ierīces izveide

```bash
rdc machine provision prod-2 --provider my-linode
```

Komanda:

1. Izveido virtuālo mašīnu.
2. Gaida SSH.
3. Reģistrē ierīci konfigurācijā.
4. Instalē Rediacc aģentu un tā atkarības.
5. Konfigurē starpniekserveri un DNS, bāzes domēnu ņemot no citām šīs konfigurācijas ierīcēm, ja vien nav norādīts `--base-domain`.

`--region`, `--type` un `--image` vienai ierīcei aizstāj sniedzēja noklusējumus. `--no-infra` izlaiž starpniekservera un DNS soli, un `--debug` izdrukā detalizētu izvadi.

## Ierīces likvidēšana

```bash
rdc machine deprovision prod-2
```

Komanda iznīcina virtuālo mašīnu un izņem to no konfigurācijas. Tā prasa apstiprinājumu, ja vien nav norādīts `--force`, un darbojas tikai ar ierīcēm, kas izveidotas ar `machine provision`. `--archive-repos` arhivē ierīcē izvietoto repozitoriju konfigurācijas ierakstus, saglabājot piekļuves datus, un tos var atjaunot.

Komanda vispirms uzskaita ierīcē esošos repozitorijus. Tā tiek noraidīta, arī ar `--force`, ja kādu no tiem pašreizējā konfigurācija nenosauc vai ja sarakstu nevar nolasīt, jo citas konfigurācijas repozitorijs tiktu zaudēts. Ierīci, kuras vairs nav vai kura vairs neatbild, no konfigurācijas izņem ar `rdc machine remove prod-2`, kas neko neiznīcina. Serveri, kas joprojām pastāv, pēc tam izdzēsiet pie pakalpojumu sniedzēja.

## Saistītās lapas

- [Ierīces iestatīšana](/lv/docs/setup) ar roku izveidotiem serveriem
- [Publiskās datplūsmas iestatīšana](/lv/docs/setup-infrastructure) starpniekservera un DNS solim
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore), lai aizsargātu repozitorijus pirms ierīces likvidēšanas
