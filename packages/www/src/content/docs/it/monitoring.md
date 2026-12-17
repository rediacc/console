---
title: "Monitoraggio"
description: "Controlla la salute di macchine e repository, container, servizi e storage, ed esegui la diagnostica dalla CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: it
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Monitoraggio

La CLI riporta lo stato di salute di una macchina, dei suoi repository, container e servizi, e dell'ambiente locale. Ogni controllo è di sola lettura e restituisce un codice di uscita, quindi gli stessi comandi funzionano a mano e in CI.

## Salute della macchina

```bash
rdc machine health server-1
```

Il report copre risorse di sistema, container, servizi systemd, salute del disco, mount e utilizzo dei repository, backup, licenze, processi obsoleti dell'agente Rediacc, salute dei repository e certificati del proxy. Ogni problema ha un codice, una gravità (`info`, `warning`, `error` o `critical`), un soggetto e un dettaglio. Un problema con una correzione sicura porta anche un `fix`.

| Codice di uscita | Significato |
|---|---|
| `0` | Nessun problema |
| `1` | Avviso |
| `2` | Errore |
| `3` | Critico: un disco in errore, oppure un container o servizio in un ciclo di riavvii |

Aggiungi `--output json` per il report completo, con `findings` e una voce `repo_health` per ogni repository.

Un certificato a meno di 21 giorni dalla scadenza genera `cert.expiry.near` (un avviso, un errore sotto i 7 giorni). Il proxy rinnova con 30 giorni di anticipo, quindi un avviso significa che il rinnovo fallisce da giorni. `acme.challenge.cname-shared` segnala i record DNS che fanno collidere i rinnovi. Entrambi si correggono con la [riparazione](/it/docs/monitoring-repair).

## Salute del repository

Un Rediaccfile può definire una funzione `health()`: l'uscita `0` è ok, `1` un avviso e `2` un errore ([Servizi](/it/docs/services)).

```bash
rdc repo health my-app@server-1
```

Un repository senza un controllo `health()` stampa **no check** e termina con `0`; non viene mai riportato come integro. Un controllo che scade, viene terminato o non riesce a raggiungere la macchina è un errore. `rdc machine health` esegue il controllo di ogni repository montato e riporta il livello peggiore nel proprio codice di uscita.

## Container, servizi e repository

`rdc machine status` accetta un flag per ogni vista. Ogni vista accetta `--output json`.

| Comando | Mostra |
|---|---|
| `rdc machine status server-1` | Host, memoria, disco, datastore e panoramica per repository |
| `rdc machine status server-1 --containers` | Stato dei container, salute, CPU, memoria e repository proprietario |
| `rdc machine status server-1 --services` | Unità systemd, stato e numero di riavvii |
| `rdc machine status server-1 --repositories` | Dimensione, stato del mount, daemon Docker, container e uso del disco |

`--health-check` aggiunge controlli attivi sui container. `--stability-check` segnala le unità fallite e quelle con più di 3 riavvii. `--search <text>` filtra i repository per nome o percorso di mount.

## Salute dello storage

`rdc machine status server-1 --storage-health` riporta quota, allocazione, dati unici e condivisi e spazio recuperabile per repository, più un riepilogo del pool. Vedi [Salute dello storage e scrub](/it/docs/monitoring-storage).

## Riparazione

`rdc machine repair` applica le correzioni sicure ai problemi di salute e ricontrolla. Classi, finestre di manutenzione, riparazione dei repository e ancora ACME sono in [Riparazione](/it/docs/monitoring-repair).

## Diagnostica

```bash
rdc doctor
```

`rdc doctor` controlla la CLI, Node.js, l'agente Rediacc, Docker, la configurazione attiva, la chiave SSH e il supporto alle macchine virtuali locali. Ogni controllo riporta OK, Warning o Error, e il codice di uscita è `0`, `1` o `2` di conseguenza. Eseguilo per primo quando qualcosa non funziona.

## Prontezza dei servizi durante i deploy

Durante `repo up`, i servizi che Docker riporta come integri sono considerati affidabili subito. Gli altri servizi HTTP vengono sondati via TCP per un massimo di 15 secondi. Un [health check di Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) sui servizi a avvio lento dà ai deploy un chiaro segnale di prontezza.

## Correlati

- [Monitoraggio: riparazione](/it/docs/monitoring-repair)
- [Monitoraggio: salute dello storage e scrub](/it/docs/monitoring-storage)
- [Risoluzione dei problemi](/it/docs/troubleshooting)
- [Servizi](/it/docs/services)
- [Integrazione SIEM](/it/docs/siem-integration)
