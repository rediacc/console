---
title: "Retention e storage dei backup"
description: "Dichiara quanta cronologia di snapshot conservare, ritarda le richieste distruttive e leggi lo storage attivo e quello in attesa."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: it
sourceHash: "d9a509cf877e79ad"
sourceCommit: "40f8fc93310ad83b65425f5bbaf96d61ceaf756e"
---

# Retention e storage dei backup

Il server applica la retention sul chunk store, quindi non serve alcuna pulizia lato client. Una policy appartiene a una linea di repository: un repository e i suoi fork condividono un'unica cronologia, e una policy impostata sul nome copre l'intera famiglia. Ogni flusso di backup (un repository su una macchina) è inoltre protetto per conto proprio, quindi la retention non rimuove mai gli snapshot più recenti di un flusso né il suo anchor corrente, e un fork che pota la propria cronologia non può intaccare il minimo garantito di un altro flusso.

Se non è dichiarata alcuna policy, si applica un valore predefinito del server o del piano.

## Dichiarare una policy

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Leggi la policy in vigore e la sua provenienza con `rdc backup retention my-app`.
2. Esegui `preview` per vedere cosa eliminerebbe la prossima pulizia e quanto spazio libererebbe. Non viene eliminato nulla.
3. Esegui `set` con almeno una regola. `set` sostituisce ogni regola, quindi passa ogni volta la policy completa, e `set` senza regole viene rifiutato.
4. Esegui `clear` per tornare al valore predefinito. Non significa mai non conservare nulla, né conservare tutto.

| Regola | Conserva |
|------|-------|
| `--keep-last <n>` | Gli snapshot più recenti |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Lo snapshot più recente di ciascuno di quel numero di periodi |
| `--keep-within <duration>` | Ogni snapshot entro quell'intervallo dal più recente del flusso, come `24h` |
| `--stream <id>` | Applica la policy a un solo flusso |

Una strategia può portare la policy per i propri repository: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, e `--retention none` la rimuove. Anche gli snapshot che superano i controlli sono protetti, vedi [Verifica e riparazione](/it/docs/backup-restore-verify).

Un singolo snapshot si elimina con `rdc backup snapshots delete my-app <snapshot-id>`, e i dati che usava solo quello vengono liberati dalla successiva garbage collection. Uno snapshot di un fork viene rifiutato sotto il nome della sua applicazione, quindi indica il fork, come `my-app:test`. Quando il repository di uno snapshot non è più nella configurazione, lo elimina una persona da un terminale digitandone l'id. Lo stesso vale per `rdc backup purge --lineage <id>` quando dell'applicazione restano solo dei fork.

## Eliminazione ritardata

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Con una finestra di `D` giorni (da 0 a 30), l'eliminazione di uno snapshot, lo svuotamento di un repository (`rdc backup purge`) e una modifica della retention che conserva meno attendono tutti `D` giorni, e fino ad allora si possono annullare con `undelete` o `purge --cancel`. Uno snapshot eliminato continua a essere ripristinabile durante l'attesa, e il proprietario e gli admin vengono avvisati subito. Una modifica che conserva di più si applica immediatamente. La rimozione dei byte avviene `D + 7` giorni dopo la richiesta.

Limiti: la finestra è applicata dal server dell'account e non dall'object store, quindi non si tratta di storage WORM. Non protegge da un proprietario o admin che aspetta la scadenza, né dalla perdita dello storage stesso quando esiste una sola destinazione.

## Storage attivo e in attesa

`rdc backup usage` riporta due valori. Attivo è ciò che gli snapshot conservati possono ripristinare, e solo questo conta sulla quota del piano. In attesa è lo storage che nessuno snapshot conservato nomina più, trattenuto per 7 giorni di tolleranza prima dell'eliminazione e non addebitato.

Lo storage in attesa è limitato al doppio della quota del piano. Oltre il limite, a un flusso che ha eseguito un commit meno di 60 minuti fa viene rifiutato un nuovo caricamento finché non si svuota, e l'esecuzione conta come obiettivo mancato. Un flusso che gira ogni ora o più lentamente non viene mai rifiutato. `rdc backup reconcile --check` confronta il registro dei byte memorizzati con lo store e termina con 1 in caso di differenza.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Pulizia](/it/docs/pruning)
- [Destinazioni di backup](/it/docs/backup-destinations)
