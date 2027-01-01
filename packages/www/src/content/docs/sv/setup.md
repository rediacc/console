---
title: "Konfigurera en maskin"
description: "Skapa en konfiguration, registrera en server och provisionera den för krypterade repositoryn."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: sv
sourceHash: "af09c2e52c2868a8"
---

# Konfigurera en maskin

En maskin är en server som är värd för repositoryn. Det tar tre kommandon att sätta upp en: skapa en konfiguration, registrera servern och provisionera den. Publik trafik, lagringsbackender och provisionering i molnet är valfria och har egna sidor.

## Skapa en konfiguration

En konfiguration är en namngiven fil med SSH-inställningar, maskiner och repositorymappningar. Den sparas i `~/.config/rediacc/<name>.json`. Standardkonfigurationen heter `rediacc.json` och skapas automatiskt vid första användningen.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Vill du byta nyckel senare kör du `rdc config ssh set --key <path>`.

## Lägg till en maskin

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Alternativ | Beskrivning |
|--------|-------------|
| `--ip <address>` | Serverns IP-adress eller värdnamn |
| `--user <username>` | SSH-användare, som behöver `sudo`-rättigheter |
| `--port <port>` | SSH-port, `22` som standard |

Kommandot hämtar serverns SSH-värdnycklar. Efter en ominstallation av servern uppdaterar du dem med `rdc machine scan-keys server-1`. Visa registrerade maskiner med `rdc machine list`.

## Provisionera maskinen

```bash
rdc machine setup server-1
```

Kommandot installerar den matchande Rediacc-agenten, Docker, containerd och verktygen för diskkryptering, skapar systemanvändaren `rediacc` och förbereder datalagret som rymmer krypterade repositoryn. Det går säkert att köra igen.

| Alternativ | Beskrivning |
|--------|-------------|
| `--datastore-path <path>` | Datalagrets katalog på servern, `/mnt/rediacc` som standard |
| `--datastore-size <size>` | Andel av disken som tilldelas, `95%` som standard. Godtar `50G` eller `1T` |
| `--offline` | Installation på en isolerad maskin utan internet: inga anrop till pakethanteraren, så Docker och dess verktyg måste redan vara installerade |
| `--no-converge` | Hoppa över omstarten av repositorydaemoner som har en äldre körtidslayout |
| `--debug` | Utförliga utdata |

Datalagrets backender och storleksändring beskrivs i [Datalager](/sv/docs/setup-datastore).

## Verifiera anslutningen

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Det första kommandot kör ett kommando över SSH. `rdc doctor` kontrollerar de lokala verktygen, SSH-nyckeln och konfigurationen. Fel förklaras i [Felsökning](/sv/docs/troubleshooting).

## Konfiguration av infrastrukturen

En maskin som tar emot publik trafik behöver en basdomän, publika adresser och en kontaktadress för TLS. De ställs in med `rdc machine infra set` och skickas till maskinen med `rdc machine infra push`. Alternativen och DNS-beteendet beskrivs i [Konfigurera publik trafik](/sv/docs/setup-infrastructure).

## Flera konfigurationer

Ha en konfiguration per miljö och välj den i valfritt kommando med `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` skriver ut den aktiva konfigurationen. Miljövariabeln `REDIACC_CONFIG` väljer en konfiguration för ett helt skal.

## Relaterat

- [Datalager](/sv/docs/setup-datastore) för lokal lagring och Ceph-lagring
- [Konfigurera publik trafik](/sv/docs/setup-infrastructure) för domäner, TLS och DNS
- [Provisionering i molnet](/sv/docs/setup-cloud-provisioning) för att skapa servrar hos en leverantör
- [Systemkrav](/sv/docs/requirements) för vilka serveroperativsystem som stöds
- [Repositoryn](/sv/docs/repositories) för nästa steg
