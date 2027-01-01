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
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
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

1. Leggi la policy in vigore e la sua provenienza con `rdc backup retention my-app`. Senza un nome, il comando elenca solo le policy che sono state impostate, con un'applicazione e i suoi fork in una riga.
2. Esegui `preview` per vedere cosa eliminerebbe la prossima pulizia e quanto spazio libererebbe. Non viene eliminato nulla.
3. Esegui `set` con almeno una regola. `set` sostituisce ogni regola, quindi passa ogni volta la policy completa, e `set` senza regole viene rifiutato.
4. Esegui `clear` per tornare al valore predefinito. A quel punto si applica il valore predefinito, che elimina anche i backup più vecchi. Con una finestra di eliminazione ritardata, la modifica può avere effetto più tardi.

| Regola | Conserva |
|------|-------|
| `--keep-last <n>` | Gli snapshot più recenti |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Lo snapshot più recente di ciascuno di quel numero di periodi |
| `--keep-within <duration>` | Ogni snapshot entro quell'intervallo dal più recente del flusso, come `24h` |
| `--stream <id>` | Applica la policy a un solo flusso |

Una strategia può portare la policy per i propri repository: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, e `--retention none` la rimuove. La policy viene inviata alle applicazioni che la strategia stessa copre. Una strategia che copre solo un fork non imposta alcuna policy, perché un fork condivide la cronologia della sua applicazione. Per lo stesso motivo, una policy su un'applicazione rimuove anche i vecchi backup dei suoi fork.

Quando due strategie con policy diverse coprono la stessa applicazione, non viene inviata nessuna delle due policy, e `rdc backup schedule` indica entrambe le strategie. Assegna loro lo stesso `--retention`, escludi l'applicazione da una delle due, oppure imposta una policy per l'applicazione stessa con `retention set`. Una policy già in vigore resta tale fino ad allora, e `rdc backup retention clear my-app` torna al valore predefinito.

Sono protetti anche gli snapshot più recenti che hanno superato un controllo, vedi [Verifica e riparazione](/it/docs/backup-restore-verify).

Un singolo snapshot si elimina con `rdc backup snapshots delete my-app <snapshot-id>`. I dati che usava solo quello vengono rimossi 7 giorni dopo il periodo di [eliminazione ritardata](#delayed-destruction). Uno snapshot di un fork viene rifiutato sotto il nome della sua applicazione, quindi indica il fork, come `my-app:test`. Quando il repository di uno snapshot non è più nella configurazione, lo elimina una persona da un terminale digitandone l'id.

## Dopo l'eliminazione di un repository

| Eliminato | I suoi backup cloud |
|---------|-------------------|
| Un'applicazione, da una persona che approva con una passkey | I backup restano così come sono fino a 7 giorni dopo che la macchina ha lasciato il disco, o fino alla fine del periodo di [eliminazione ritardata](#delayed-destruction) se è più tardi. Poi i 3 snapshot più recenti di ogni flusso vengono conservati per 90 giorni, e poi scadono |
| Un'applicazione, da uno script o da un'IA, o senza quell'approvazione | I backup restano, e contano nella quota del piano, finché una persona non li elimina |
| Un'applicazione, con `rdc repo delete my-app --now --purge-backups` | Vengono eliminati tutti al termine del periodo di attesa, anche quelli dei suoi fork. Solo una persona può farlo. In uno script, l'applicazione viene eliminata, i suoi backup restano e il comando termina con un errore che indica il comando per eliminarli |
| Un fork | I backup restano, e contano nella quota del piano, finché una persona non li elimina o la policy di retention dell'applicazione non li rimuove |

La macchina conserva il disco di un'applicazione per almeno 7 giorni, o per niente con `--now`.

Gli snapshot di un fork eliminato sono memorizzati insieme a quelli della sua applicazione. Una persona li elimina uno per uno, come sopra. `rdc backup purge my-app` li elimina tutti insieme, con ogni backup dell'applicazione, quando termina il periodo di eliminazione ritardata.

### L'applicazione è già stata eliminata

Dopo un'eliminazione con `--now`, `rdc backup purge my-app` funziona ancora. Dopo qualsiasi altra eliminazione il nome dell'applicazione non è più nella configurazione, quindi i suoi backup si eliminano tramite il suo id:

```bash
rdc backup purge --lineage <id>
```

1. Prendi il comando con l'id dall'output dell'eliminazione, oppure esegui `rdc backup purge my-app`, che lo indica. Anche `rdc backup usage` elenca gli id.
2. Digita ancora una volta l'id quando il comando lo chiede.
3. Per annullare prima che termini il periodo di attesa, esegui lo stesso comando con `--cancel`.

Quando i fork dell'applicazione sono ancora nella configurazione, vengono eliminati anche i loro backup, e può farlo solo una persona da un terminale. Senza i suoi backup, un'applicazione si può ancora recuperare con `rdc repo undelete` finché la sua macchina conserva il disco.

## Eliminazione ritardata

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Con una finestra di `D` giorni (da 0 a 30, 7 per impostazione predefinita), l'eliminazione di uno snapshot, lo svuotamento di un repository (`rdc backup purge`) e una modifica della retention che conserva meno attendono tutti `D` giorni, e fino ad allora si possono annullare con `undelete` o `purge --cancel`. Uno snapshot eliminato continua a essere ripristinabile durante l'attesa, e il proprietario e gli admin vengono avvisati subito. Una modifica che conserva di più si applica immediatamente. Uno svuotamento elimina i dati al termine della finestra. Dopo l'eliminazione di uno snapshot o una modifica che conserva meno, i dati vengono rimossi `D + 7` giorni dopo la richiesta.

Limiti: la finestra è applicata dal server dell'account e non dall'object store, quindi non si tratta di storage WORM. Non protegge da un proprietario o admin che aspetta la scadenza, né dalla perdita dello storage stesso quando esiste una sola destinazione.

## Storage attivo e in attesa

`rdc backup usage` riporta due valori. Attivo è ciò che gli snapshot conservati possono ripristinare, e solo questo conta sulla quota del piano. In attesa è lo storage che nessuno snapshot conservato nomina più, trattenuto per 7 giorni di tolleranza prima dell'eliminazione e non addebitato.

Lo storage in attesa è limitato al doppio della quota del piano. Oltre il limite, a un flusso che ha eseguito un commit meno di 60 minuti fa viene rifiutato un nuovo caricamento finché non si svuota, e l'esecuzione manca il proprio [obiettivo di protezione](/it/docs/backup-restore-critical). Un flusso che gira ogni ora o più lentamente non viene mai rifiutato. `rdc backup reconcile --check` confronta il registro dei byte memorizzati con lo store e termina con 1 in caso di differenza.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Pulizia](/it/docs/pruning)
- [Destinazioni di backup](/it/docs/backup-destinations)
