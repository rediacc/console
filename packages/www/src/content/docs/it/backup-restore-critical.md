---
title: "Backup di livello critico"
description: "Dichiara un obiettivo di protezione per un repository che deve perdere minuti e non un giorno, metti l'applicazione in quiescenza con un hook e regola la dimensione delle celle."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: it
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Backup di livello critico

Un repository che deve perdere minuti e non un giorno dichiara un obiettivo di protezione. Gli snapshot girano allora con una cadenza breve, vengono caricate solo le celle modificate e l'account sorveglia l'obiettivo.

## Dichiarare un obiettivo

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Misura quanto cambia il repository con `rdc backup churn`. Il risultato fornisce una proiezione e una dimensione di cella consigliata.
2. Dichiara l'obiettivo per un repository con `--repo-rpo <repo>=<duration>`, oppure per ogni repository coperto dalla strategia con `--rpo <duration>` (almeno `5m`, `none` lo azzera).
3. Leggi la stima del costo mensile stampata dal comando. Un repository senza misurazione viene rifiutato finché non è stato eseguito `churn`, oppure finché non si passa `--no-estimate`. `--dry-run` mostra la modifica senza scriverla.

L'obiettivo è una finestra di perdita: il tempo tra l'ultima modifica che un ripristino può recuperare e un guasto, tempo di caricamento incluso. Un'esecuzione che termina oltre l'obiettivo è un mancato obiettivo anche quando lo snapshot riesce. `rdc machine health` mostra il valore ottenuto accanto all'obiettivo.

Un repository invariato registra un'esecuzione `unchanged` invece di un nuovo snapshot. Ogni esecuzione ha una scadenza, quindi un'esecuzione bloccata viene terminata e conta come mancata. Più repository di una stessa macchina condividono un unico slot di esecuzione.

## Avvisi di obiettivo mancato

Un flusso con un obiettivo invia un proprio avviso quando la sua prossima esecuzione è in ritardo o le ultime tre esecuzioni hanno mancato l'obiettivo, al massimo una volta per flusso ogni 6 ore. L'avviso indica l'obiettivo, il valore ottenuto e il motivo. Il rilevamento gira ogni ora, quindi un avviso può ritardare di un'ora rispetto al mancato obiettivo. Un flusso senza obiettivo resta nel riepilogo giornaliero.

## Hook pre-backup

Un repository può mettere in quiescenza la propria applicazione attorno al congelamento con due funzioni facoltative del Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

In un'esecuzione a caldo viene eseguito `backup_prepare`, il filesystem viene congelato, e `backup_finish` viene sempre eseguito dopo, anche dopo un prepare fallito. Il caricamento inizia solo dopo il ritorno di `backup_finish`, quindi l'applicazione non viene mai trattenuta durante il caricamento. Ogni funzione ha un timeout di 30 secondi per impostazione predefinita (al massimo 300) e viene terminata oltre tale limite. Uno snapshot che ha usato l'hook viene registrato come `app-quiesced`, e uno senza come `crash-consistent`. Un'esecuzione a freddo non usa mai l'hook.

L'hook è codice del repository ed è eseguito senza le credenziali di backup. Un hook che fallisce o scade viene registrato e segnalato, e un finish scaduto genera subito un avviso perché l'applicazione potrebbe essere ancora in quiescenza.

## Dimensione delle celle

La cella predefinita è di 4 MiB. Un repository con piccole scritture sparse, come un archivio di posta, carica molti meno byte con 1 MiB, mentre scritture grandi e raggruppate non traggono alcun vantaggio da una cella più piccola. `rdc backup churn` consiglia una dimensione, e `--repo-cell-size mail=1M` la applica con `strategy set`.

Cambiare la dimensione delle celle riavvia da zero il repository: ogni cella viene caricata di nuovo, viene addebitata come attiva finché la retention non scarta la vecchia catena, e i fork sulla vecchia griglia smettono di deduplicare. Un'esecuzione pianificata non cambia mai la griglia da sola. Una dimensione che dividerebbe l'immagine in più di 262.144 celle viene rifiutata.

## Correlati

- [Retention e storage](/it/docs/backup-restore-retention)
- [Backup pianificati](/it/docs/backup-restore-schedules)
- [Verifica e riparazione](/it/docs/backup-restore-verify)
