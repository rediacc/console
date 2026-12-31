---
title: "Copie da macchina a macchina"
description: "Invia un repository a un'altra macchina, riportalo indietro, elenca ciò che ha lasciato un push e migra un repository tra macchine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: it
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Copie da macchina a macchina

`rdc repo push` e `rdc repo pull` copiano un repository cifrato tra due macchine già presenti nella configurazione, via SSH. La copia in sé non coinvolge alcun server dell'account né storage cloud. Entrambi i comandi richiedono una licenza di repository valida, e una Licenza gratuita è sufficiente ([Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)). Per la cronologia a un dato istante, usa invece gli [snapshot](/it/docs/backup-restore-snapshots).

Ogni comando agisce su un solo repository, indicato con un ref (`name`, `name:tag` o `name@machine`). Non esiste una forma per tutti i repository.

## Un fork su un'altra macchina

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Questo comando crea un fork temporaneo, lo invia a `server-1`, rimuove il fork temporaneo dalla prima macchina e avvia la copia sull'altra macchina. La configurazione la registra come `my-app-server-1:staging`. Senza `--up`, la copia non viene avviata.

- L'originale continua a funzionare e non viene modificato.
- Tutti i dati dell'app vengono copiati, comprese le password memorizzate. Anche i limiti di risorse.
- Dopo un'interruzione, esegui di nuovo lo stesso comando. Riprende da dove si era fermato.

Se `server-1` non ha un dominio, la copia non ha un indirizzo pubblico. Per assegnargliene uno:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

L'immagine viene copiata con lo stesso GUID, quindi si tratta di un backup o di una migrazione, non di un fork. Per una copia indipendente, [crea un fork sull'altra macchina](#a-fork-on-another-machine). Il primo push trasferisce l'intera immagine. Con i push successivi vengono inviati solo i blocchi modificati rispetto a un'immagine di base conservata, senza alcun flag. La copia arriva come artefatto di backup, non come repository in esecuzione. Per trasformarla in un repository:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opzione | Effetto |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destinazione. Un nome di storage viene rifiutato |
| `--provision <provider>` | Crea la destinazione tramite un provider cloud se manca |
| `--checkpoint` | Non è accettato in questa versione. L'app si avvia dal suo disco |
| `--force` | Sovrascrive un backup esistente |
| `--bwlimit <limit>` | Limite di trasferimento, come `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Sceglie esplicitamente l'immagine di base o la strategia di delta a blocchi |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Smonta il repository se è montato. Il pull rifiuta di sostituire un repository in uso, compresi quelli basati su directory.
2. Esegui il pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` e `--strategy` corrispondono a quelli del push.
3. Passa `--up` per montare e distribuire con lo stesso comando, oppure esegui `rdc repo up` dopo.

## Quando la copia a destinazione può essere più recente

Un push o un pull sostituisce la copia a destinazione solo quando quella copia è uno stato precedente di ciò che viene inviato. Ogni normale aggiornamento della copia è di questo tipo, e non viene chiesto nulla.

| La copia a destinazione | Cosa succede |
|-----------------------------|--------------|
| È ciò che un trasferimento precedente da qui ha lasciato lì | Viene sostituita |
| Da allora è stata usata lì, oppure al suo posto è stato messo qualcos'altro | Il trasferimento viene rifiutato prima che venga inviato qualcosa, anche con `--force` |
| Nulla prova quale delle due sia più vecchia | Viene messa da parte, e il trasferimento prosegue |

Il risultato del trasferimento nomina una copia messa da parte, con la sua dimensione e l'ultima scrittura. La copia resta finché una persona non la elimina. `rdc machine health` la segnala, e segnala anche i trasferimenti rifiutati, con codice di uscita 1 finché qualcuno non decide. Sulla macchina che tiene la copia, questo comando mostra ciascuna di esse con i comandi per recuperarla o eliminarla:

```bash
sudo renet repository put-aside --list
```

Il primo trasferimento dopo un aggiornamento può mettere da parte una copia una volta, perché nessun trasferimento precedente ha lasciato una registrazione. Viene conservata una sola copia per ogni repository. Quando è in dubbio una seconda, il trasferimento viene rifiutato.

Avviare uno standby conta come usarlo, e il push successivo verso di esso viene rifiutato. Per provare uno standby, fai lì un fork della copia e avvia il fork.

Una scrittura conta in base alla sua data e ora. rdc non vede una scrittura che restituisce a un file di un repository basato su directory esattamente la data e ora di prima, come possono fare `rsync --inplace -t` o un contenitore VeraCrypt.

Un pull non controlla prima lo spazio libero. Sulla macchina che esegue il pull può servire spazio fino alla dimensione del repository. Quando il disco si riempie, il pull fallisce, ciò che ha scaricato viene rimosso e la copia presente lì resta com'era.

È l'rdc che avvia il trasferimento a decidere tutto questo, quindi a ogni computer e a ogni job che esegue push serve un rdc attuale.

## Vedere cosa ha lasciato un push

```bash
rdc repo list --machine server-1
```

La copia compare con il proprio nome. Una seconda riga con un GUID grezzo è la base conservata che rende incrementale il push successivo. `rdc backup list --machine <machine>` legge solo le cartelle `hot/` e `cold/` delle esecuzioni pianificate, quindi non mostra una copia inviata con push.

## Migrare

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migrazione trasferisce in due fasi, una copia in blocco mentre il repository è in esecuzione e un breve arresto per il delta. Sposta il repository: al termine sulla vecchia macchina non è più in esecuzione nulla. Il suo disco viene conservato lì per almeno 7 giorni, oppure, con `--keep-source`, finché una persona non lo elimina. Vedi [il vecchio disco](/it/docs/repositories-migrate#the-old-disk). Il push lascia intatta l'origine.

| Opzione | Effetto |
|--------|--------|
| `--provision <provider>` | Crea la destinazione tramite un provider come `hetzner` o `linode` |
| `--checkpoint` | Non è accettato in questa versione. L'app si avvia dal suo disco |
| `--skip-dns` | Salta l'aggiornamento dei record DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Come per il push |

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Download dei backup](/it/docs/backup-download)
- [Repository](/it/docs/repositories)
