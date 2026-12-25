---
title: "Verifica e riparazione dei backup"
description: "Controlla che gli snapshot si ripristinino, dimostra che la chiave del disco funziona, ripara i chunk danneggiati, recupera ciò che resta e leggi gli avvisi di errore."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: it
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Verifica e riparazione dei backup

Uno snapshot caricato non è ancora uno snapshot che si ripristina. Ogni snapshot ha uno stato di verifica, e i controlli qui sotto lo fanno avanzare.

| Stato | Impostato da | Dimostra |
|-------|--------|--------|
| `unverified` | Ogni nuovo snapshot | Ancora nulla |
| `verified` | Il controllo a campione dopo un'esecuzione, `--deep` o un passaggio `--store` pulito | L'anchor o i chunk memorizzati corrispondono ai loro hash |
| `proven` | `rdc backup check` o `--restore-test` | La chiave del disco apre contenuto reale |
| `failed` | Qualsiasi controllo che ha trovato un problema | Non ci si può fare affidamento |

Uno snapshot `failed` resta tale finché non passa un controllo che ha letto gli stessi dati. La retention conserva inoltre lo snapshot `verified` più recente e quello `proven` più recente di ogni flusso, e l'eliminazione di uno dei due viene rifiutata.

## Eseguire un controllo

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` ricalcola l'hash di ogni cella sulla macchina.
- `--store` fa ricalcolare al server l'hash di ogni chunk memorizzato e nomina quelli mancanti o danneggiati. Riguarda il repository con i suoi fork e le sue copie su altre macchine, perché condividono i chunk.
- `--restore-test` ripristina dallo store lo snapshot dell'anchor con un nome temporaneo, lo confronta ed elimina la copia. `--restore-to <machine>` lo esegue altrove quando la sorgente non ha spazio libero.
- `rdc backup check` prende lo snapshot più recente di questo repository proveniente dalla sua macchina, ne apre l'elenco con la chiave del disco e ripristina un file in una directory temporanea. Controlla un fork come `name:tag`. `--path <file>` sceglie il file. Uno snapshot senza un elenco memorizzato non è `proven`.

Le prime tre opzioni non si possono combinare. Le unità pianificate non hanno alcuna chiave del disco, quindi `check` e `--restore-test` si eseguono dalla CLI. Un `check` ogni mese e un `--restore-test` ogni trimestre sono una cadenza ragionevole.

## Verifica pianificata

`rdc backup schedule` aggiunge un controllo a campione di celle casuali dopo ogni esecuzione e un timer giornaliero che verifica per intero un repository per esecuzione, ruotando su tutti. Il blocco `verify` di una strategia regola questo comportamento.

## Dimostrare il ripristino su ogni macchina

Una macchina che non ha mai fatto un ciclo completo non è sottoposta a backup.

1. Esegui `rdc backup snapshot my-app`.
2. Confermalo con `rdc backup manifests my-app -o json`.
3. Esegui `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Confronta la copia, poi esegui `rdc repo delete my-app-drill --yes`.

Il repository attivo resta intatto. Mantieni in funzione qualsiasi disposizione di backup precedente finché questa prova non è stata superata.

## Riparazione e recupero

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` fa rileggere al server ogni oggetto danneggiato, lo elimina solo se è ancora errato e ricarica la cella dall'anchor della macchina. Rifiuta di procedere mentre un backup occupa la linea, contrassegna gli snapshot interessati come `failed` e termina con un codice diverso da zero quando all'anchor manca un chunk. `--dry-run` non modifica nulla.

`--salvage` serve per gli snapshot che non si possono riparare. Ripristina solo con un nuovo nome, scrive le celle danneggiate come buchi, le elenca per intervallo di byte e termina con un codice diverso da zero con `restored-damaged`. Un buco nell'intestazione di cifratura del repository rende l'immagine non apribile, ma un singolo file lontano da una cella danneggiata si ripristina comunque con `--path`.

## Chiavi degli elenchi

Gli elenchi degli snapshot sono sigillati con una chiave pubblica che la CLI installa quando la pianificazione viene distribuita. `rdc backup toc-key sync my-app --dry-run` la controlla, e `--replace` ne sostituisce una diversa. Uno snapshot senza elenco si ripristina comunque per intero.

## Avvisi di errore

Uno snapshot o una verifica falliti, o un flusso che smette di riportare, arrivano all'account come un unico messaggio email di riepilogo giornaliero per abbonamento, controllato dalla preferenza sulla salute dei backup nella pagina Notifications del portale. `rdc machine health` mostra una verifica fallita e termina con un codice diverso da zero. Gli obiettivi aggiungono propri avvisi, vedi [Backup di livello critico](/it/docs/backup-restore-critical).

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Snapshot dei backup](/it/docs/backup-restore-snapshots)
