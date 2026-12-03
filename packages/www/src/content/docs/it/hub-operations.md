---
title: "Operazioni dell'Hub"
description: "Monitora gli ambienti dell'Hub con la dashboard e il registro di audit, e ripulisci i dati per utente abbandonati."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: it
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Operazioni dell'Hub

Questa pagina tratta le attività quotidiane di un Hub in esecuzione: la dashboard, il registro di audit e la pulizia dei dati utente abbandonati. Per l'installazione, vedi [Hub](/it/docs/hub).

## Dashboard

Ogni utente ha una dashboard su `/_hub/dashboard` nel dominio dell'Hub. Mostra gli ambienti in esecuzione con stato e template, link con un clic a ciascuna route, i timer di inattività, e per ogni utente l'uso del disco e il numero di container e immagini. Le statistiche si aggiornano circa ogni 30 secondi.

## Registro di audit

Ogni evento di container o immagine avviato da un utente su un daemon per utente (create, start, stop, destroy, kill, pull, push) viene aggiunto come riga JSON a `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Il registro continua attraverso checkpoint e ripristino. Limitane la dimensione con `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Pulire i dati abbandonati

Su host attivi da molto tempo si accumulano data-root per utente. Mostra l'anteprima e poi rimuovi quelle il cui daemon non esiste più e che sono più vecchie della soglia (30 giorni per impostazione predefinita):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Per eseguirlo ogni giorno, pianifica il comando con un timer systemd (`OnCalendar=daily`, `Persistent=true`) il cui servizio esegue il secondo comando.

## Fermare l'ambiente di un utente

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Correlati

- [Hub](/it/docs/hub)
- [Configurazione dell'Hub](/it/docs/hub-configuration)
- [OAuth dell'Hub](/it/docs/hub-oauth)
- [Backup e ripristino](/it/docs/backup-restore)
