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
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

Il registro continua quando un container viene rimosso e ne viene creato uno nuovo. Limitane la dimensione con `logrotate`:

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

Su host attivi da molto tempo si accumulano data-root per utente. Mostra l'anteprima e poi rimuovi quelle il cui daemon non esiste più e che sono più vecchie della soglia (30 giorni per impostazione predefinita). Anche le immagini al loro interno vengono rimosse:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Per eseguirlo ogni giorno, pianifica il secondo comando con lo scheduler dell'host, ad esempio cron. `--max-age` accetta ore, giorni o settimane, come `12h`, `30d` o `2w`, ma non `0`.

## Fermare l'ambiente di un utente

La [dashboard](#dashboard) ha un pulsante **Stop** su ogni ambiente. Gli utenti fermano il proprio. Un amministratore vede tutti gli ambienti e può fermare ciascuno di essi. L'arresto termina i processi in esecuzione. Il workspace e la cartella home restano, tranne in [modalità effimera](/it/docs/hub-configuration#ephemeral-mode).

Per indicare gli amministratori, imposta `HUB_ADMIN_USERS` in `hub/.env` con i loro nomi utente, separati da virgole, e riavvia l'Hub sulla macchina:

```bash
sudo systemctl restart rediacc-hub
```

Il riavvio non ferma gli ambienti, e gli utenti restano connessi.

Root può lavorare anche sulla macchina dell'Hub, senza accesso. Quando l'Hub è in ascolto su una porta diversa da 7112, aggiungi `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

La rimozione di un utente presso il provider ha effetto dall'accesso successivo. `signout` termina subito l'accesso e chiude i terminali aperti, ma l'ambiente continua a girare fino a `stop` o al timeout di inattività. Disconnetti un utente prima di fermare l'ambiente, perché la richiesta successiva di un utente connesso lo riavvia.

`HUB_ADMIN_USERS`, i tre comandi e `--max-age` in giorni o settimane richiedono un agente Rediacc più recente della 4.0.1. `rdc machine setup <machine>` lo aggiorna.

## Correlati

- [Hub](/it/docs/hub)
- [Configurazione dell'Hub](/it/docs/hub-configuration)
- [OAuth dell'Hub](/it/docs/hub-oauth)
- [Backup e ripristino](/it/docs/backup-restore)
