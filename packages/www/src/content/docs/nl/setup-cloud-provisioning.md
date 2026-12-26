---
title: "Servers in de cloud aanmaken"
description: "Maak en verwijder servers bij een cloudprovider vanuit de rdc-CLI, inclusief installatie en proxyconfiguratie."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: nl
sourceHash: "c11ae943b94e8040"
---

# Servers in de cloud aanmaken

In plaats van een server handmatig aan te maken, registreert u één keer een cloudprovider en laat u `rdc machine provision` de virtuele machine aanmaken, registreren en instellen. Het aanmaken verloopt via [OpenTofu](https://opentofu.org/), dat op het werkstation geïnstalleerd moet zijn.

## Voorbereiden

1. Installeer OpenTofu via [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registreer een SSH-sleutel in de configuratie, zodat nieuwe servers die vertrouwen:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Zet het API-token van de provider in een omgevingsvariabele. Het token wordt nooit op de opdrachtregel meegegeven.

## Een provider toevoegen

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Optie | Beschrijving |
|--------|-------------|
| `--provider <source>` | Bekende provider, zoals `linode/linode` of `hetznercloud/hcloud`. Er zijn er maar een paar getest. De instellingen voor AWS, Azure en Google Cloud zijn nog niet getest |
| `--source <source>` | OpenTofu-bron van een eigen provider, met `--resource`, `--ipv4-output` en `--ssh-key-attr` om die te koppelen |
| `--token-env <var>` | Omgevingsvariabele die het API-token bevat |
| `--region <region>`, `--type <type>`, `--image <image>` | Standaardwaarden voor nieuwe machines |
| `--ssh-user <user>` | SSH-gebruiker, standaard `root` |

`--provider` of `--source` is verplicht. `rdc provider list` toont de geregistreerde providers en `rdc provider remove <name>` verwijdert er een.

## Een machine aanmaken

```bash
rdc machine provision prod-2 --provider my-linode
```

De opdracht:

1. Maakt de virtuele machine aan.
2. Wacht op SSH.
3. Registreert de machine in de configuratie.
4. Installeert de Rediacc-agent en zijn afhankelijkheden.
5. Configureert de proxy en DNS, met het basisdomein van andere machines in de configuratie, tenzij `--base-domain` is opgegeven.

`--region`, `--type` en `--image` overschrijven de standaardwaarden van de provider voor één machine. `--no-infra` slaat de stap voor proxy en DNS over, en `--debug` toont uitgebreide uitvoer.

## Een machine verwijderen

```bash
rdc machine deprovision prod-2
```

De opdracht vernietigt de virtuele machine en verwijdert die uit de configuratie. Ze vraagt om bevestiging, tenzij `--force` is opgegeven, en werkt alleen voor machines die met `machine provision` zijn aangemaakt. `--archive-repos` archiveert de vermeldingen in de configuratie van repository's die op de machine staan, waarbij de inloggegevens bewaard en herstelbaar blijven.

De opdracht toont eerst de repository's op de machine. Ze wordt geweigerd, ook met `--force`, als de huidige configuratie een ervan niet noemt of als de lijst niet gelezen kan worden, omdat de repository van een andere configuratie verloren zou gaan. Een machine die niet meer bestaat of niet meer antwoordt, haalt u uit de configuratie met `rdc machine remove prod-2`, dat niets vernietigt. Een server die nog bestaat, verwijdert u daarna bij de provider.

## Gerelateerd

- [Machine instellen](/nl/docs/setup) voor handmatig aangemaakte servers
- [Openbaar verkeer instellen](/nl/docs/setup-infrastructure) voor de stap met proxy en DNS
- [Back-up en herstel](/nl/docs/backup-restore) om repository's te beschermen voordat u een machine verwijdert
