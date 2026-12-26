---
title: "Opsætning af maskiner"
description: "Opret en konfiguration, registrer en server, og klargør den til krypterede repositories."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: da
sourceHash: "af09c2e52c2868a8"
---

# Opsætning af maskiner

En maskine er en server, der hoster repositories. Opsætningen kræver tre kommandoer: opret en konfiguration, registrer serveren, og klargør den. Offentlig trafik, lagerbackends og klargøring i skyen er valgfrie og beskrevet på deres egne sider.

## Opret en konfiguration

En konfiguration er en navngivet fil med SSH-indstillinger, maskiner og tilknytninger af repositories. Den gemmes i `~/.config/rediacc/<name>.json`. Standardkonfigurationen er `rediacc.json` og oprettes automatisk ved første brug.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Vil du skifte nøglen senere, så kør `rdc config ssh set --key <path>`.

## Tilføj en maskine

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Mulighed | Beskrivelse |
|--------|-------------|
| `--ip <address>` | Serverens IP-adresse eller værtsnavn |
| `--user <username>` | SSH-bruger, som skal have `sudo`-rettigheder |
| `--port <port>` | SSH-port, `22` som standard |

Kommandoen henter serverens SSH-værtsnøgler. Når en server er geninstalleret, opdaterer du dem med `rdc machine scan-keys server-1`. Vis de registrerede maskiner med `rdc machine list`.

## Klargør maskinen

```bash
rdc machine setup server-1
```

Kommandoen installerer den tilsvarende Rediacc-agent, Docker, containerd og værktøjerne til diskkryptering, opretter systembrugeren `rediacc` og forbereder datastoren, der indeholder krypterede repositories. Det er sikkert at køre den igen.

| Mulighed | Beskrivelse |
|--------|-------------|
| `--datastore-path <path>` | Datastorens mappe på serveren, `/mnt/rediacc` som standard |
| `--datastore-size <size>` | Andel af disken, der skal afsættes, `95%` som standard. Accepterer `50G` eller `1T` |
| `--offline` | Opsætning uden netadgang (air-gapped): ingen kald til pakkehåndteringen, så Docker og dets værktøjer skal allerede være installeret |
| `--no-converge` | Genstart ikke repository-daemoner, der kører et ældre runtimelayout |
| `--debug` | Udførligt output |

Backends til datastoren og ændring af størrelse er beskrevet i [Datastores](/da/docs/setup-datastore).

## Kontrollér forbindelsen

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Den første kommando kører én kommando over SSH. `rdc doctor` kontrollerer den lokale værktøjskæde, SSH-nøglen og konfigurationen. Fejl er forklaret i [Fejlfinding](/da/docs/troubleshooting).

## Konfiguration af infrastrukturen

En maskine, der betjener offentlig trafik, kræver et basisdomæne, offentlige adresser og en TLS-kontakt. De sættes med `rdc machine infra set` og sendes til maskinen med `rdc machine infra push`. Mulighederne og DNS-adfærden er beskrevet i [Opsætning af offentlig trafik](/da/docs/setup-infrastructure).

## Flere konfigurationer

Hav én konfiguration pr. miljø, og vælg den på en hvilken som helst kommando med `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` udskriver den aktive konfiguration. Miljøvariablen `REDIACC_CONFIG` vælger en for en hel shell.

## Relateret

- [Datastores](/da/docs/setup-datastore) om lokal lagerplads og Ceph
- [Opsætning af offentlig trafik](/da/docs/setup-infrastructure) om domæner, TLS og DNS
- [Klargøring i skyen](/da/docs/setup-cloud-provisioning) om at oprette servere hos en udbyder
- [Systemkrav](/da/docs/requirements) om understøttede serveroperativsystemer
- [Repositories](/da/docs/repositories) om det næste trin
