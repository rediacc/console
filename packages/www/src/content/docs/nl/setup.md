---
title: "Machine instellen"
description: "Maak een configuratie, registreer een server en richt hem in voor versleutelde repository's."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: nl
sourceHash: "af09c2e52c2868a8"
---

# Machine instellen

Een machine is een server die repository's host. U stelt er een in met drie opdrachten: maak een configuratie, registreer de server en richt hem in. Openbaar verkeer, opslagbackends en servers in de cloud aanmaken zijn optioneel en staan op eigen pagina's.

## Een configuratie maken

Een configuratie is een benoemd bestand met SSH-instellingen, machines en de toewijzingen van repository's. Ze wordt bewaard in `~/.config/rediacc/<name>.json`; de standaardconfiguratie is `rediacc.json` en wordt bij het eerste gebruik automatisch aangemaakt.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Wilt u later van sleutel wisselen, voer dan `rdc config ssh set --key <path>` uit.

## Een machine toevoegen

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Optie | Beschrijving |
|--------|-------------|
| `--ip <address>` | IP-adres of hostnaam van de server |
| `--user <username>` | SSH-gebruiker, die `sudo`-rechten nodig heeft |
| `--port <port>` | SSH-poort, standaard `22` |

De opdracht haalt de SSH-hostsleutels van de server op. Is een server opnieuw geïnstalleerd, ververs ze dan met `rdc machine scan-keys server-1`. Met `rdc machine list` ziet u de geregistreerde machines.

## De machine inrichten

```bash
rdc machine setup server-1
```

De opdracht installeert de bijpassende Rediacc-agent, Docker, containerd en de tools voor schijfversleuteling, maakt de systeemgebruiker `rediacc` aan en bereidt de datastore voor die de versleutelde repository's bevat. U kunt die opdracht veilig opnieuw uitvoeren.

| Optie | Beschrijving |
|--------|-------------|
| `--datastore-path <path>` | Map van de datastore op de server, standaard `/mnt/rediacc` |
| `--datastore-size <size>` | Deel van de schijf dat wordt toegewezen, standaard `95%`; `50G` of `1T` mag ook |
| `--offline` | Installatie zonder internet (air-gapped): geen aanroepen van de pakketbeheerder, dus Docker en de bijbehorende tools moeten al zijn geïnstalleerd |
| `--no-converge` | Daemons van repository's met een oudere runtime-indeling niet herstarten |
| `--debug` | Uitgebreide uitvoer |

Backends voor de datastore en het wijzigen van de grootte staan bij [Datastores](/nl/docs/setup-datastore).

## De verbinding controleren

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

De eerste opdracht voert één opdracht via SSH uit. `rdc doctor` controleert de lokale tools, de SSH-sleutel en de configuratie. Fouten worden uitgelegd bij [Problemen oplossen](/nl/docs/troubleshooting).

## Configuratie van de infrastructuur

Een machine die openbaar verkeer afhandelt, heeft een basisdomein, openbare adressen en een TLS-contactadres nodig. Die stelt u in met `rdc machine infra set` en verstuurt u met `rdc machine infra push`. De opties en het DNS-gedrag staan bij [Openbaar verkeer instellen](/nl/docs/setup-infrastructure).

## Meerdere configuraties

Houd één configuratie per omgeving aan en kies die bij elke opdracht met `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` toont de actieve configuratie. De omgevingsvariabele `REDIACC_CONFIG` kiest er een voor een hele shell.

## Gerelateerd

- [Datastores](/nl/docs/setup-datastore) voor lokale opslag en Ceph
- [Openbaar verkeer instellen](/nl/docs/setup-infrastructure) voor domeinen, TLS en DNS
- [Servers in de cloud aanmaken](/nl/docs/setup-cloud-provisioning) om servers bij een provider aan te maken
- [Vereisten](/nl/docs/requirements) voor de ondersteunde besturingssystemen voor servers
- [Repository's](/nl/docs/repositories) voor de volgende stap
