---
title: "Pilveteenuse loomine"
description: "Loo ja hävita servereid pilveteenuse pakkujas rdc CLI-st, seadistuse ja proksi konfiguratsiooniga."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: et
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Pilveteenuse loomine

Serveri käsitsi loomise asemel registreeri pilveteenuse pakkuja üks kord ja lase `rdc machine provision` luua virtuaalmasin, registreerida see ja seadistada. Loomine käib läbi [OpenTofu](https://opentofu.org/), mis peab töökohas paigaldatud olema.

## Ettevalmistus

1. Paigalda OpenTofu aadressilt [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registreeri SSH-võti seadistuses, et uued serverid seda usaldaksid:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Ekspordi pakkuja API token keskkonnamuutujas. Tokenit ei anta kunagi käsureal.

## Pakkuja lisamine

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Valik | Kirjeldus |
|--------|-------------|
| `--provider <source>` | Tuntud pakkuja, näiteks `linode/linode` või `hetznercloud/hcloud`. Testitud on ainult mõned. AWS-i, Azure'i ja Google Cloudi seadeid pole veel testitud |
| `--source <source>` | Kohandatud pakkuja OpenTofu allikas, koos valikutega `--resource`, `--ipv4-output` ja `--ssh-key-attr` selle vastendamiseks |
| `--token-env <var>` | Keskkonnamuutuja, mis hoiab API tokenit |
| `--region <region>`, `--type <type>`, `--image <image>` | Uute masinate vaikeväärtused |
| `--ssh-user <user>` | SSH-kasutaja, vaikimisi `root` |

Nõutav on kas `--provider` või `--source`. `rdc provider list` näitab registreeritud pakkujaid ja `rdc provider remove <name>` kustutab ühe.

## Masina loomine

```bash
rdc machine provision prod-2 --provider my-linode
```

Käsk:

1. Loob virtuaalmasina.
2. Ootab SSH-d.
3. Registreerib masina seadistuses.
4. Paigaldab Rediacci agendi ja selle sõltuvused.
5. Seadistab proksi ja DNS-i, võttes baasdomeeni naabermasinatelt, kui `--base-domain` pole antud.

`--region`, `--type` ja `--image` kirjutavad pakkuja vaikeväärtused üle ühe masina jaoks. `--no-infra` jätab proksi ja DNS-i sammu vahele ning `--debug` prindib üksikasjaliku väljundi.

## Masina hävitamine

```bash
rdc machine deprovision prod-2
```

Käsk hävitab virtuaalmasina ja eemaldab selle seadistusest. See küsib kinnitust, kui pole antud `--force`, ja töötab ainult masinatega, mis on loodud käsuga `machine provision`. `--archive-repos` arhiveerib masinale paigutatud hoidlate seadistuskirjed, mandaadid säilitatakse ja on taastatavad.

Käsk loetleb kõigepealt masinas olevad hoidlad. Sellest keeldutakse, ka `--force` korral, kui mõnda neist praegune seadistus ei nimeta või kui loendit ei saa lugeda, sest teise seadistuse hoidla läheks kaotsi. Masin, mida enam pole või mis enam ei vasta, eemaldatakse seadistusest käsuga `rdc machine remove prod-2`, mis ei hävita midagi. Kui server on veel olemas, kustuta see seejärel pakkuja juures.

## Seotud

- [Masina ülesseadmine](/et/docs/setup) käsitsi loodud serverite jaoks
- [Avaliku liikluse seadistus](/et/docs/setup-infrastructure) proksi ja DNS-i sammu jaoks
- [Varundamine ja taastamine](/et/docs/backup-restore) hoidlate kaitsmiseks enne hävitamist
