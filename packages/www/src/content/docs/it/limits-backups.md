---
title: Limiti e quota dei backup
description: Limiti di concorrenza, retention e quota di storage per i backup di Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: it
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# Limiti e quota dei backup

Un backup è limitato da regole di concorrenza, dalla policy di retention e da una quota di storage per abbonamento.

## Limiti

| Limite | Valore |
|---|---|
| Snapshot per repository | Nessun limite oltre la quota di storage. Ogni snapshot si ripristina in modo indipendente |
| Snapshot simultanei di uno stesso repository | 1. Una seconda esecuzione viene saltata, non messa in coda. Eseguila di nuovo dopo |
| Snapshot a freddo simultanei | 1 per datastore. Un secondo `rdc backup snapshot --cold` viene rifiutato subito e non ferma nulla |
| Frequenza dei backup | Nessun intervallo minimo. Limita la velocità di caricamento con `rdc backup strategy set <name> --bwlimit "6M"` |
| Backup tra macchine | Supportato. La destinazione deve avere spazio sufficiente nel datastore |

## Retention

Dichiara la retention con `rdc backup retention set` e i flag `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` o `--keep-within`. La retention viene applicata lato server. Mostra l'anteprima di una policy con `rdc backup retention preview`. `rdc backup retention clear` rimuove la policy, e tornano a valere le impostazioni predefinite del piano o del server. Ogni piano ha un proprio massimo per questi valori.

## Quota di storage

Gli snapshot vanno su un chunk storage ospitato, misurato per abbonamento in **byte unici fisici memorizzati**: ciò che resta dopo la deduplicazione. Gli snapshot che condividono dati, e i repository di una stessa famiglia di fork, contano quei dati una sola volta. La quota per piano è nella [pagina dei prezzi](/it/pricing). Un abbonamento può avere una deroga propria, quindi controlla il valore reale:

```bash
rdc backup usage
```

Gli account registrati (gratuiti) non hanno storage ospitato ed eseguono il backup sul proprio store S3.

La quota viene controllata prima che i dati si muovano. Uno snapshot che la supererebbe viene rifiutato quando la macchina chiede di caricare. Raggiungere esattamente la quota è consentito, e un byte in più viene rifiutato. Un caricamento ancora in corso conta come usato. Superare la quota non elimina mai nulla: i nuovi caricamenti si fermano e gli snapshot esistenti restano.

## Quando un abbonamento scade

Lo storage dei backup diventa di sola lettura. Gli snapshot esistenti restano leggibili e non se ne caricano di nuovi. Quando un piano a pagamento termina e l'account passa al piano Gratuito, i dati vengono conservati per almeno **30 giorni** e poi eliminati. Quando un abbonamento scade senza questo passaggio, i dati vengono conservati per **60 giorni**. Una sospensione di per sé non elimina nulla. Un rimborso sull'abbonamento mette in pausa l'eliminazione.

Le copie da macchina a macchina fatte con `rdc repo push` non usano questa quota. Finiscono nel datastore di destinazione e sono limitate dal suo spazio libero.

## Correlati

- [Destinazioni di backup](/it/docs/backup-destinations)
- [Backup e ripristino](/it/docs/backup-restore)
- [Limiti e quote](/it/docs/limits)
