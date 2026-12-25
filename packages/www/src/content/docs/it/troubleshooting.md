---
title: "Risoluzione dei problemi"
description: "Soluzioni per i problemi comuni di SSH, configurazione, repository, servizi, Docker e terminale, e come contattare il supporto."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: it
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Risoluzione dei problemi

La maggior parte dei problemi compare in pochi posti: la connessione SSH, la configurazione della macchina, i servizi di un repository o il suo daemon Docker. Inizia con `rdc doctor`, che controlla la CLI, l'agente Rediacc, Docker e la configurazione attiva e termina con `0`, `1` (avvisi) o `2` (errori).

## La connessione SSH fallisce

1. Verifica la connessione con `rdc term connect server-1 -c "hostname"`. Controlla DNS, porta SSH e autenticazione con chiave in un solo passaggio.
2. Conferma indirizzo, utente e porta con `rdc machine list`.
3. Connettiti a mano con `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` per distinguere un problema della CLI da uno di rete.
4. Aggiorna le chiavi host con `rdc machine scan-keys server-1`.

## Chiave host non corrispondente

Un server reinstallato o chiavi SSH cambiate producono "host key verification failed". Recupera le chiavi nuove, il che aggiorna la configurazione:

```bash
rdc machine scan-keys server-1
```

## La configurazione della macchina fallisce

- L'utente SSH richiede `sudo` senza password.
- Il server richiede spazio libero su disco.
- Riesegui con `--debug` per un output dettagliato: `rdc machine setup server-1 --debug`.

Le cause specifiche delle distribuzioni (SELinux, AppArmor, gestori di pacchetti, un modulo del kernel mancante) sono in [Risoluzione dei problemi: distribuzioni](/it/docs/troubleshooting-distributions).

## La creazione del repository fallisce

- Conferma che la configurazione della macchina sia stata completata, così il datastore esiste.
- Controlla lo spazio libero su disco.
- Esegui di nuovo la configurazione per reinstallare l'agente Rediacc se manca.

## I servizi non si avviano

1. Controlla che il Rediaccfile sia Bash valido.
2. Controlla che chiami `renet compose --`, non `docker compose` ([Servizi](/it/docs/services)).
3. Controlla che le immagini si possano scaricare, per esempio con `renet compose -- pull` in `up()`.
4. Leggi i log dei container:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permesso negato

- Le operazioni sui repository passano da `sudo` sul server, quindi l'utente SSH deve poterlo usare.
- Controlla i permessi della directory del datastore.

## Problemi con Docker

Container sul Docker dell'host invece che su quello del repository, nessuna rete dentro `docker run` e un daemon che fallisce dopo un aggiornamento dell'agente Rediacc sono trattati in [Risoluzione dei problemi: Docker](/it/docs/troubleshooting-docker).

## Errori di permesso in VS Code

Un errore come `scp: ... Permission denied` su `rdc vscode connect` deriva da file lasciati da una sessione di una versione più vecchia dell'agente Rediacc. Le versioni attuali riparano la proprietà alla connessione. Se l'errore persiste, [riavvia il daemon del repository](/it/docs/troubleshooting-docker) e connettiti di nuovo.

## Il terminale non si apre

- Esegui i comandi in linea con `rdc term connect server-1 -c "ls -la"`.
- Aggiungi `--external` per forzare una finestra di terminale separata.
- Su Linux, installa `gnome-terminal`, `xterm` o un altro emulatore di terminale.

## Contattare il supporto

Quando queste soluzioni non bastano, la pagina Support del portale (`/account/support`) invia un messaggio al team Rediacc. Le risposte sono previste entro 48 ore.

1. Esegui `rdc doctor` e conserva il suo output.
2. Scegli un oggetto: General Inquiry, Technical Support, Partnership, Disaster Recovery oppure Other.
3. Descrivi il problema con il comando, il testo dell'errore e la macchina coinvolta.
4. Seleziona **Send Message**.

## Correlati

- [Monitoraggio](/it/docs/monitoring)
- [Risoluzione dei problemi: Docker](/it/docs/troubleshooting-docker)
- [Servizi](/it/docs/services)
- [Requisiti](/it/docs/requirements)
