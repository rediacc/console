---
title: "Download dei backup"
description: "Copia l'immagine cifrata di un repository in una directory locale o su un disco esterno, conserva un file per snapshot oppure ricostruiscila dallo store dei backup senza alcuna macchina."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: it
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Download dei backup

`rdc backup download` conserva una copia dell'immagine cifrata di un repository in una directory locale o su un disco esterno. La copia è lo stesso testo cifrato presente sulla macchina, e la chiave del disco che la apre resta nella configurazione, quindi la registrazione all'[archivio di configurazione](/it/docs/config-storage) è il modo per tenerla al sicuro. Senza la chiave del disco l'immagine non può essere aperta.

## Scaricare da una macchina

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Monta il disco. `--to` deve essere una directory esistente e scrivibile, e non viene mai creata.
2. Esegui il comando. A ogni esecuzione il repository viene fotografato temporaneamente, le differenze vengono inviate con rsync e viene confrontato uno sha256 con lo snapshot della macchina.
3. Trova l'immagine in `<machine>/<name>.<tag>.<time>.img`, con accanto un file `.state.json`.

Ogni esecuzione scrive un file proprio, quindi le copie precedenti restano. Per risparmiare trasferimento e spazio, aggiungi `--update`: l'esecuzione trasforma allora la copia precedente più recente nel nuovo snapshot con un delta rsync, e la destinazione ha bisogno di spazio per una copia, non per due. La copia più vecchia poi non esiste più, e l'output indica entrambi gli snapshot. `--update <file>` sceglie un'altra copia. Lo spazio libero viene controllato prima.

Flag utili: `--all -m <machine>` copia ogni repository grand della macchina (`--include-forks` aggiunge i fork), `--bwlimit <rate>` limita la banda (`100Mbps`, `12.5M`), `--checkpoint` congela prima il repository, `--retries <n>` imposta i tentativi dopo un errore di rete (predefinito 3), `--skip-verify` salta il confronto sha256 e `--skip-space-check` avvisa invece di rifiutare quando lo spazio libero potrebbe non bastare.

### Esecuzioni interrotte

Il file di stato registra `status`, che resta `incomplete` (non utilizzabile) finché un'esecuzione non viene verificata. Dopo un'interruzione, esegui di nuovo lo stesso comando. Vengono inviate solo le differenze, e termina con codice 0 quando lo stato è `complete`.

### Requisiti e dischi

Il trasferimento richiede in locale rsync 3.1.3 o successivo, senza alcun ripiego su SFTP. Su macOS esegui `brew install rsync`, perché l'openrsync incluso non può eseguirlo. Su Windows installa MSYS2 con rsync, oppure usa l'app desktop. FAT32 non può contenere un file oltre 4 GiB, e l'esecuzione viene rifiutata. exFAT senza supporto ai file sparse memorizza l'intera dimensione apparente.

## Scaricare dallo store dei backup

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` ricostruisce l'immagine dal chunk store senza coinvolgere alcuna macchina. Accetta esattamente un nome di repository e nessuno dei flag di download da macchina visti sopra, perché il recupero dallo store verifica ogni chunk e riprende da solo.

- **Token.** `REDIACC_TOKEN` richiede gli ambiti `backup:read` e `backup:restore`. Un login della CLI non porta mai `backup:restore`, quindi crea il token nella pagina API Tokens del portale, su un team, come proprietario o admin dell'organizzazione.
- **Snapshot.** Viene recuperato il più recente del repository indicato. Un fork ha snapshot propri, quindi indicalo come `name:tag`. `--at <time|snapshot>` ne sceglie un altro, e `--from <storeId>` legge uno [store](/it/docs/backup-destinations) indicato per nome.
- **Script.** Quando i backup del repository provengono da due macchine e `rdc` non può stabilire quale si intenda, uno script viene rifiutato. Indica la macchina una volta, come `mail@<machine>`, e lo stesso comando funziona ogni notte. Per una macchina che non è nella configurazione, il rifiuto stampa un codice da usare al posto del suo nome.
- **Ripresa.** Un recupero interrotto conserva la copia parziale, e lo stesso comando prosegue.

L'immagine viene scritta in `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` è l'ora UTC e l'id breve dello snapshot, quindi ogni snapshot mantiene il proprio file e un download non ne modifica mai un altro. Fuori da Linux resta cifrata e non può essere aperta in locale, quindi va inviata a una macchina Linux con `rdc backup upload`.

Per risparmiare trasferimento e spazio, `--update <file>` trasforma un'immagine più vecchia della stessa directory nello snapshot scaricato. L'immagine più vecchia poi non esiste più, e l'output indica entrambi gli snapshot.

## Caricare di nuovo una copia

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` invia un'immagine scaricata a una macchina e la registra come nuovo repository. Il trasferimento riprende dopo un'interruzione, e la macchina controlla lo sha256 e verifica che l'immagine sia un repository cifrato valido prima di collocarla. Il file di stato accanto all'immagine fornisce la chiave del disco, oppure `--from-repo <name>` indica il repository che la fornisce se il file è andato perso. Altri flag: `--as <name>` assegna il nome al repository, `--datastore <name>` sceglie il datastore, `--up` lo avvia, `--bwlimit` e `--retries` corrispondono a quelli del download, e `--skip-verify` salta il confronto sha256.

Un'immagine caricata riporta i dati propri del cliente. La sua prima licenza non aspetta mai per il numero di macchine, anche se il repository si avvia giorni dopo o da un altro computer con la stessa configurazione. Se l'account non conosce il repository da cui l'immagine è stata copiata, la licenza conta come nuovo lavoro, e `rdc` lo segnala prima del trasferimento. Un `rdc` più vecchio che modifica la configurazione prima di quella prima licenza perde l'origine, e la licenza conta allora come nuovo lavoro: aggiornare prima ogni `rdc` che usa la configurazione.

## Snapshot di trasferimento obsoleti

Un trasferimento interrotto bruscamente può lasciare il proprio snapshot. `rdc machine prune <machine>` lo rimuove (`--dry-run` mostra prima l'elenco).

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Copie da macchina a macchina](/it/docs/backup-restore-machine-copy)
- [Pulizia](/it/docs/pruning)
