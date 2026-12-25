---
title: "Destinazioni di backup"
description: "Invia ogni strategia di backup a più di uno store, ripristina dallo store che contiene lo snapshot migliore e leggi una riga di stato per destinazione."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: it
sourceHash: "b01b885de3164b32"
sourceCommit: "ca087e2d584b89f26a36ed19fba9705c57671b42"
---

# Destinazioni di backup

Una strategia di backup può scrivere su più di uno store. Ogni destinazione è un punto di ripristino separato, con il proprio snapshot e la propria riga di stato, quindi uno store in errore non compromette mai gli altri. Tutti gli store appartengono a un unico account.

## Store

Ogni abbonamento ha uno store chiamato `home`, su cui scrive una destinazione che non indica alcuno store. Si possono registrare altri due tipi.

- `hosted-r2`: una seconda regione ospitata. La registrazione richiede un id e la regione.
- `customer-s3`: un bucket su S3, RustFS o qualsiasi servizio compatibile con S3. La registrazione richiede un id, l'endpoint HTTPS, il bucket, la regione di firma (predefinita `us-east-1`) e una coppia di chiavi di accesso.

Una macchina non conserva mai le chiavi di un bucket del cliente, solo URL di breve durata per un unico store.

La registrazione è una chiamata API dell'account, non un comando `rdc`: `POST /backups/stores` registra, `GET /backups/stores` elenca e `DELETE /backups/stores/<id>` ritira. Le modifiche richiedono un token API con l'ambito `backup:manage`, creato da un proprietario o admin attuale dell'organizzazione, mentre l'elenco richiede `backup:read`. Ogni modifica viene registrata nell'audit, e nessun elenco mostra un segreto.

Il server controlla uno store prima di accettarlo. Gli store che non applicano i checksum vengono rifiutati, un endpoint deve usare HTTPS sulla porta 443 e non deve trovarsi in una rete interna, e uno store che rifiuta un'eliminazione viene registrato con la pulizia disattivata. Registrare un id già esistente ne ruota le credenziali. Uno store non può essere ritirato finché una destinazione attiva lo indica, e `home` non può essere ritirato.

Il piano limita il numero di store, `home` compreso: 1 con la licenza gratuita, 2 con il piano Gratuito, 3 con Professional, 5 con Business e 10 con Enterprise.

## Indicare lo store di una destinazione

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` richiede `--destination` e per impostazione predefinita vale `home`. Due destinazioni attive della stessa strategia non possono indicare lo stesso store, e uno store non registrato viene rifiutato con l'elenco degli id registrati.

Ogni esecuzione pianificata crea uno snapshot per destinazione attiva, nell'ordine di dichiarazione. Una destinazione fallita non fa saltare la successiva, e l'esecuzione termina comunque con un codice diverso da zero. `--replicate-from <storeId>` rende una destinazione una replica che il server dell'account riempie a partire da un altro store, quindi la macchina non vi carica nulla.

## Ripristinare da uno store

`backup restore`, `backup browse --at` e `backup download --store` accettano `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Senza `--from`, il server dell'account ordina gli store che contengono la linea di snapshot, mettendo per primo quello il cui snapshot più recente ha superato l'ultima verifica. Il comando parte da lì e passa oltre quando l'errore dipende dallo store: un errore del server, una concessione rifiutata o un endpoint che non risponde. Uno snapshot mancante, scaduto o danneggiato appare uguale ovunque, quindi in quel caso viene mostrato l'errore. Con `--from` viene letto solo quello store. Se l'ordinamento non può essere letto, si usa `home`.

## Stato per destinazione

`rdc backup status` stampa una riga per destinazione: lo store, la sua ultima esecuzione e il risultato, il suo snapshot più recente, l'esito dell'ultima verifica e se la pulizia è attiva. Lo snapshot più recente è quello di un repository qualsiasi della macchina, perciò due colonne in più indicano i singoli repository: `stopped` elenca quelli il cui backup proprio è in ritardo, e `noBackup` quelli senza un backup proprio. Un backup fermo fa terminare il comando con codice di uscita 1. Un backup mancante non lo fa, perché una pianificazione può escludere apposta un repository. Uno store su cui l'account non può riferire mostra `-`, e il controllo delle esecuzioni mancate viene eseguito per ogni store.

## Quota e pulizia

Gli store ospitati contano sulla quota del piano in base ai byte unici fisici memorizzati, mostrati da `rdc backup usage`. Per un bucket del cliente i byte non vengono contati, ma i metadati conservati per esso sono misurati come quelli di uno store ospitato.

Uno store con la pulizia disattivata conserva ogni oggetto. Gli snapshot scaduti non vengono più proposti per il ripristino, e il bucket cresce finché lo stesso id non viene registrato di nuovo con chiavi che possono eliminare.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Retention e storage](/it/docs/backup-restore-retention)
- [Backup pianificati](/it/docs/backup-restore-schedules)
