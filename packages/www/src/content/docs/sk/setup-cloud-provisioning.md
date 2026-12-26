---
title: "Zriaďovanie serverov v cloude"
description: "Vytvárajte a rušte servery u poskytovateľa cloudu z CLI rdc, vrátane nastavenia a konfigurácie proxy."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: sk
sourceHash: "c11ae943b94e8040"
---

# Zriaďovanie serverov v cloude

Namiesto ručného vytvárania servera zaregistrujte raz poskytovateľa cloudu a nechajte `rdc machine provision` vytvoriť virtuálny stroj, zaregistrovať ho a nastaviť. Zriaďovanie prebieha cez [OpenTofu](https://opentofu.org/), ktorý musí byť nainštalovaný na pracovnej stanici.

## Príprava

1. Nainštalujte OpenTofu z [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Zaregistrujte kľúč SSH v konfigurácii, aby mu nové servery dôverovali:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportujte token API poskytovateľa do premennej prostredia. Token sa nikdy neodovzdáva na príkazovom riadku.

## Pridanie poskytovateľa

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Voľba | Popis |
|--------|-------------|
| `--provider <source>` | Známy poskytovateľ, napríklad `linode/linode` alebo `hetznercloud/hcloud`. Otestovaných je len niekoľko. Nastavenia pre AWS, Azure a Google Cloud zatiaľ nie sú otestované |
| `--source <source>` | Zdroj OpenTofu pre vlastného poskytovateľa, s `--resource`, `--ipv4-output` a `--ssh-key-attr` na jeho namapovanie |
| `--token-env <var>` | Premenná prostredia s tokenom API |
| `--region <region>`, `--type <type>`, `--image <image>` | Predvolené hodnoty pre nové stroje |
| `--ssh-user <user>` | Používateľ SSH, predvolene `root` |

Vyžaduje sa `--provider` alebo `--source`. `rdc provider list` zobrazí zaregistrovaných poskytovateľov a `rdc provider remove <name>` jedného odstráni.

## Zriadenie stroja

```bash
rdc machine provision prod-2 --provider my-linode
```

Príkaz:

1. Vytvorí virtuálny stroj.
2. Počká na SSH.
3. Zaregistruje stroj v konfigurácii.
4. Nainštaluje agenta Rediacc a jeho závislosti.
5. Nakonfiguruje proxy a DNS, pričom základnú doménu preberie z ostatných strojov, ak nezadáte `--base-domain`.

`--region`, `--type` a `--image` prepíšu predvolené hodnoty poskytovateľa pre jeden stroj. `--no-infra` preskočí krok proxy a DNS a `--debug` vypíše podrobný výstup.

## Zrušenie stroja

```bash
rdc machine deprovision prod-2
```

Príkaz zničí virtuálny stroj a odstráni ho z konfigurácie. Ak nezadáte `--force`, vyžiada si potvrdenie. Funguje iba pre stroje vytvorené cez `machine provision`. `--archive-repos` archivuje položky konfigurácie repozitárov umiestnených na stroji; prihlasovacie údaje sa zachovajú a dajú sa obnoviť.

Príkaz najprv vypíše repozitáre na stroji. Odmietne sa, aj s `--force`, keď niektorý z nich aktuálna konfigurácia neuvádza alebo keď sa zoznam nedá prečítať, pretože repozitár z inej konfigurácie by sa stratil. Stroj, ktorý už neexistuje alebo už neodpovedá, sa z konfigurácie odstráni príkazom `rdc machine remove prod-2`, ktorý nič neničí. Ak server ešte existuje, odstráňte ho potom u poskytovateľa.

## Súvisiace

- [Nastavenie stroja](/sk/docs/setup) pre servery vytvorené ručne
- [Nastavenie verejnej prevádzky](/sk/docs/setup-infrastructure) pre krok proxy a DNS
- [Zálohovanie a obnovenie](/sk/docs/backup-restore) na ochranu repozitárov pred zrušením
