---
title: Rezerves kopēšanas špikeris
description: "Īsa uzziņa par rdc rezerves kopēšanas, atjaunošanas, glabāšanas, grafiku un migrācijas komandām."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: lv
sourceHash: "22a622101e3c983b"
---

# Rezerves kopēšanas špikeris

Komandas momentuzņēmumiem, atjaunošanai, glabāšanai, grafikiem un repozitoriju pārcelšanai starp ierīcēm. Momentuzņēmumi nonāk gabalu krātuvē, kurai vajadzīgs kontu serveris un licencēts repozitorijs. Visas opcijas rāda jebkura komanda ar `--help`. Vispārīgās komandas ir lapā [RDC CLI špikeris](/lv/docs/rdc-cheat-sheet).

## Momentuzņēmumi un atjaunošana

| Komanda | Apraksts |
|---------|-------------|
| `rdc backup snapshot <repo>` | Augšupielādēt momentuzņēmumu: vispirms pilnu uzskaiti, pēc tam mainītos datus |
| `rdc backup snapshot <repo> --dry-run` | Parādīt, kas tiktu augšupielādēts |
| `rdc backup manifests <repo> -o json` | Uzskaitīt saglabātos momentuzņēmumus ar to repozitoriju un ierīci |
| `rdc backup browse <repo>` | Uzskaitīt repozitorija failus |
| `rdc backup verify <repo>` | Pārbaudīt rezerves kopiju pret gabalu krātuvi |
| `rdc backup usage` | Saglabātie baiti pret kvotu |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Atjaunot momentuzņēmumu ar jaunu nosaukumu un palaist to |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Dzēst vienu momentuzņēmumu; nākamā atkritumu savākšana atbrīvo tā datus |

## Glabāšana

| Komanda | Apraksts |
|---------|-------------|
| `rdc backup retention <repo>` | Parādīt politiku, kas tiek piemērota repozitorija līnijai |
| `rdc backup retention preview <repo>` | Parādīt, ko izdzēstu nākamā tīrīšana |
| `rdc backup retention set <repo> --keep-daily 7` | Noteikt politiku; `--stream <id>` to attiecina tikai uz vienu plūsmu |
| `rdc backup retention clear <repo>` | Noņemt politiku, lai tiktu saglabāti visi momentuzņēmumi |

## Stratēģijas un grafiki

Stratēģija saista galamērķi, grafiku un režīmu. `backup schedule` izvieto piesaistītās stratēģijas ierīcē kā taimerus.

| Komanda | Apraksts |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Izveidot vai atjaunināt stratēģiju |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Apskatīt vai dzēst stratēģijas |
| `rdc backup schedule -m <machine>` | Izvietot stratēģijas; `--dry-run` priekšskata taimerus |
| `rdc backup run [<name>] -m <machine>` | Palaist stratēģijas tūlīt |
| `rdc backup status [<name>] -m <machine>` | Taimeru stāvoklis, nesenie rezultāti un repozitoriji, kuru rezerves kopēšana ir apstājusies |
| `rdc backup cancel [<name>] -m <machine>` | Atcelt notiekošu rezerves kopēšanu |

## Repozitoriju pārcelšana starp ierīcēm

| Komanda | Apraksts |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopēt uz citu ierīci kā rezerves kopijas artefaktu |
| `rdc repo pull <repo>@<machine> --from <machine>` | Ielādēt no citas ierīces; `--up` to palaiž |
| `rdc repo migrate <repo> --to <machine>` | Pārcelt repozitoriju un atjaunināt DNS |
| `--checkpoint` | Izmantojot push, pull vai migrate: saglabāt procesu atmiņas stāvokli |
| `--provision <provider>` | Izveidot galamērķi pie mākoņpakalpojumu sniedzēja |
| `--bwlimit <limit>` | Ierobežot pārsūtīšanas joslas platumu, piemēram, `10M` |
| `--skip-dns` | Izmantojot migrate: nemainīt DNS |

Nosūtīta (push) kopija ir rezerves kopijas artefakts. Palaidiet to ar `rdc backup restore`.

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [RDC CLI špikeris](/lv/docs/rdc-cheat-sheet)
