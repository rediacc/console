---
title: "Backup e ripristino"
description: "Crea snapshot dei repository cifrati su chunk storage, dove vengono caricate solo le celle modificate e ogni snapshot si ripristina direttamente, oppure conserva una copia su un'altra macchina."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: it
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Backup e ripristino

Rediacc esegue il backup dei repository cifrati e li ripristina sulla stessa macchina o su una diversa. Ciò che lascia la macchina è testo cifrato, e per ripristinare serve la chiave del disco del repository presente nella configurazione.

Esistono due percorsi indipendenti. Un repository sottoposto a backup in un modo non lo è nell'altro.

| Percorso | Comando | Uso |
|------|---------|-----|
| Snapshot su chunk storage | `rdc backup snapshot` | Cronologia a cui tornare indietro. Il percorso principale |
| Una copia su un'altra macchina | `rdc repo push`, `rdc repo pull` | Lo stato attuale su hardware sotto controllo diretto. Nessun account cloud |

## Creare uno snapshot

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

La prima esecuzione carica ogni cella scritta. Le esecuzioni successive caricano solo le celle che lo store non contiene già, e ogni snapshot si ripristina direttamente, senza una catena di incrementali. Gli snapshot richiedono un server dell'account raggiungibile dalla macchina e un repository con licenza; senza di essi il comando viene rifiutato, `--dry-run` compreso. Vedi [Snapshot](/it/docs/backup-restore-snapshots).

## Ripristinare

`rdc backup restore` trasforma un backup in un repository attivo. È lo stesso comando per il chunk storage e per una copia lasciata da un push su una macchina.

**La prima regola del recupero:** Non lavorare mai sull'unica copia di un cliente. Fai prima una copia e ripristina in un posto nuovo.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Elenca gli id completi degli snapshot con `rdc backup manifests my-app -o json`; la tabella ne mostra una forma abbreviata. L'elenco comprende anche gli snapshot dei fork del repository e quelli di macchine su cui si trovava prima, ciascuno con il suo repository e la sua macchina.
2. Scegli il punto nel tempo con `--at`, che accetta un id di snapshot o un orario RFC 3339. Un orario si risolve nello snapshot più recente di questo repository proveniente da questa macchina, uguale o precedente a tale orario, e un orario senza snapshot precedente viene rifiutato. Prima di leggere qualsiasi cosa, il ripristino dice di quale repository, macchina e momento è lo snapshot. Se lo snapshot è di un altro repository, per esempio un fork, prima chiede, e senza terminale si ferma.
3. Assegna il nome al risultato con `--as`. Un ripristino con un nuovo nome non sovrascrive nulla, e un nome già esistente viene rifiutato.
4. Aggiungi `--up` per distribuire il repository dopo il trasferimento.

Prima di collocare qualsiasi cosa, il ripristino prova ad aprire l'immagine assemblata con la chiave del disco presente nella configurazione. Un errore non colloca nulla e mantiene il download in staging per un nuovo tentativo. `--allow-unopenable` colloca un'immagine precedente a un cambio della chiave del disco.

I segreti salvati in Rediacc non tornano con un ripristino: ometti `--up`, reimpostali con `rdc repo secret set <repo> --key <KEY> --value - --current ""`, poi avvia il repository con `rdc repo up <repo>`. Vedi [Segreti del repository](/it/docs/repositories-secrets).

| Flag | Effetto |
|------|--------|
| `--from <storeId>` | Legge un solo store indicato, senza ripiego. Vedi [Destinazioni di backup](/it/docs/backup-destinations) |
| `--any-stream` | Con `--at`, elenca anche i backup dei fork e di altre macchine e chiede quale usare. Senza terminale il comando si ferma mostrando l'elenco, e con un id di snapshot il flag conferma che si intende un altro repository |
| `--path <file-or-dir>` | Ripristina solo quel percorso, con `--at` |
| `--to <dir>` | Con `--path`, dove collocarlo |
| `--no-seed` | Recupera ogni chunk dallo store, il che dimostra che lo store è leggibile |
| `--salvage` | Prosegue oltre i chunk persi, con `--as`. Vedi [Verifica e riparazione](/it/docs/backup-restore-verify) |

L'[archivio di configurazione](/it/docs/config-storage) recupera la chiave del disco su una macchina nuova.

Un backup si apre solo con la chiave del disco del suo repository, e l'account non la possiede mai in forma leggibile. La chiave del disco si trova nella configurazione della workstation che ha creato il repository.

- **Con l'archivio di configurazione.** Esegui `rdc auth login`, poi `rdc vault enable`, aggiungi la nuova macchina e ripristina. Una chiave di sblocco o il codice di ripristino apre l'archivio.
- **Senza archivio di configurazione.** Copia il file di configurazione della vecchia workstation, o un backup di quel file, nella directory di configurazione e indicalo con `--config <name>`. Se non ne resta nessuna copia, nessuno può aprire i backup. `rdc vault enable` evita questa situazione, a condizione che sia stato eseguito prima della perdita.

## Retention

Il server pota gli snapshot secondo una policy di retention per ogni linea di repository. Dichiarane una con `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Regole, anteprime ed eliminazione ritardata sono descritte in [Retention e storage](/it/docs/backup-restore-retention).

## Storage di backup ospitato

La pagina Storage del portale, su `/account/backup-storage`, mostra l'uso del backup ospitato rispetto alla quota del piano e i repository che lo usano. Una macchina con licenza gratuita non ha backup ospitato. Oltre la quota, i backup esistenti vengono conservati e i nuovi caricamenti sono bloccati finché l'uso non scende o il piano non cresce.

## In questa sezione

- [Snapshot](/it/docs/backup-restore-snapshots): come funzionano, costo e limiti.
- [Snapshot a freddo](/it/docs/backup-restore-cold): esecuzioni coerenti a livello applicativo.
- [Copie da macchina a macchina](/it/docs/backup-restore-machine-copy): push, pull e migrazione.
- [Retention e storage](/it/docs/backup-restore-retention): policy, eliminazione ritardata, utilizzo.
- [Verifica e riparazione](/it/docs/backup-restore-verify): scala di verifica, controllo della chiave del disco, recupero.
- [Backup di livello critico](/it/docs/backup-restore-critical): obiettivi, hook, dimensione delle celle.
- [Backup pianificati](/it/docs/backup-restore-schedules): strategie e timer.

## Correlati

- [Destinazioni di backup](/it/docs/backup-destinations)
- [Download dei backup](/it/docs/backup-download)
- [Pulizia](/it/docs/pruning)
