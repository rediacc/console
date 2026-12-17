---
title: "Configurazione della macchina"
description: "Crea una configurazione, registra un server ed eseguine il provisioning per i repository cifrati."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: it
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configurazione della macchina

Una macchina è un server che ospita repository. Configurarne una richiede tre comandi: creare una configurazione, registrare il server ed eseguirne il provisioning. Traffico pubblico, backend di storage e provisioning cloud sono facoltativi e trattati nelle loro pagine.

## Creare una configurazione

Una configurazione è un file con nome che contiene impostazioni SSH, macchine e mappature dei repository. Viene memorizzata in `~/.config/rediacc/<name>.json`; la configurazione predefinita è `rediacc.json` e viene creata automaticamente al primo utilizzo.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` sostituisce la posizione dell'agente Rediacc sulle macchine remote. Per cambiare la chiave in seguito, esegui `rdc config ssh set --key <path>`.

## Aggiungere una macchina

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opzione | Descrizione |
|--------|-------------|
| `--ip <address>` | Indirizzo IP o nome host del server |
| `--user <username>` | Utente SSH, che richiede permessi `sudo` |
| `--port <port>` | Porta SSH, `22` per impostazione predefinita |

Il comando recupera le chiavi host SSH del server. Dopo la reinstallazione di un server, aggiornale con `rdc machine scan-keys server-1`. Elenca le macchine registrate con `rdc machine list`.

## Eseguire il provisioning della macchina

```bash
rdc machine setup server-1
```

Il comando installa l'agente Rediacc corrispondente, Docker, containerd e gli strumenti di cifratura del disco, crea l'utente di sistema `rediacc` e prepara il datastore che contiene i repository cifrati. Si può rieseguire senza rischi.

| Opzione | Descrizione |
|--------|-------------|
| `--datastore-path <path>` | Directory del datastore sul server, `/mnt/rediacc` per impostazione predefinita |
| `--datastore-size <size>` | Quota di disco da allocare, `95%` per impostazione predefinita; accetta `50G` o `1T` |
| `--offline` | Configurazione air-gapped: nessuna chiamata al gestore di pacchetti, quindi Docker e i suoi strumenti devono essere già installati |
| `--no-converge` | Salta il riavvio dei daemon dei repository che girano con una struttura di runtime più vecchia |
| `--debug` | Output dettagliato |

Backend del datastore e ridimensionamento sono in [Datastore](/it/docs/setup-datastore).

## Verificare la connessione

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Il primo comando esegue un comando via SSH. `rdc doctor` controlla la toolchain locale, la chiave SSH e la configurazione. Gli errori sono spiegati in [Risoluzione dei problemi](/it/docs/troubleshooting).

## Configurazione dell'infrastruttura

Una macchina che serve traffico pubblico ha bisogno di un dominio base, di indirizzi pubblici e di un contatto TLS. Si impostano con `rdc machine infra set` e si inviano con `rdc machine infra push`. Opzioni e comportamento del DNS sono in [Configurazione del traffico pubblico](/it/docs/setup-infrastructure).

## Più configurazioni

Tieni una configurazione per ogni ambiente e selezionala su qualsiasi comando con `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` stampa la configurazione attiva. La variabile d'ambiente `REDIACC_CONFIG` ne seleziona una per un'intera shell.

## Correlati

- [Datastore](/it/docs/setup-datastore) per lo storage locale e Ceph
- [Configurazione del traffico pubblico](/it/docs/setup-infrastructure) per domini, TLS e DNS
- [Provisioning cloud](/it/docs/setup-cloud-provisioning) per creare server da un provider
- [Requisiti](/it/docs/requirements) per i sistemi operativi supportati per i server
- [Repository](/it/docs/repositories) per il passo successivo
