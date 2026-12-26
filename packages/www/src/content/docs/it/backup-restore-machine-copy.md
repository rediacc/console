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
sourceHash: "5dd0a8dd9f858783"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Copie da macchina a macchina

`rdc repo push` e `rdc repo pull` copiano un repository cifrato tra due macchine già presenti nella configurazione, via SSH. La copia in sé non coinvolge alcun server dell'account né storage cloud. Entrambi i comandi richiedono una licenza di repository valida, e una Licenza gratuita è sufficiente ([Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)). Per la cronologia a un dato istante, usa invece gli [snapshot](/it/docs/backup-restore-snapshots).

Ogni comando agisce su un solo repository, indicato con un ref (`name`, `name:tag` o `name@machine`). Non esiste una forma per tutti i repository.

## Push

```bash
rdc repo push my-app --to server-1
```

L'immagine viene copiata con lo stesso GUID, quindi si tratta di un backup o di una migrazione, non di un fork. Per una copia indipendente, esegui prima `rdc repo fork` e invia il fork. Il primo push trasferisce l'intera immagine. Con i push successivi vengono inviati solo i blocchi modificati rispetto a un'immagine di base conservata, senza alcun flag. La copia arriva come artefatto di backup, non come repository in esecuzione. Per trasformarla in un repository:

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

1. Smonta il repository se è montato. Il pull rifiuta di sovrascrivere un repository montato, tranne quelli basati su directory.
2. Esegui il pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` e `--strategy` corrispondono a quelli del push.
3. Passa `--up` per montare e distribuire con lo stesso comando, oppure esegui `rdc repo up` dopo.

## Vedere cosa ha lasciato un push

```bash
rdc repo list --machine server-1
```

La copia compare con il proprio nome. Una seconda riga con un GUID grezzo è la base conservata che rende incrementale il push successivo. `rdc backup list --machine <machine>` legge solo le cartelle `hot/` e `cold/` delle esecuzioni pianificate, quindi non mostra una copia inviata con push.

## Migrare

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migrazione trasferisce in due fasi, una copia in blocco mentre il repository è in esecuzione e un breve arresto per il delta. Sposta il repository, quindi le immagini di origine vengono eliminate al termine. Passa `--keep-source` per conservarle. Il push lascia intatta l'origine.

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
