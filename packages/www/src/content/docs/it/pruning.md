---
title: "Pulizia"
description: "Rimuovi gli artefatti orfani del datastore, le immagini di repository sconosciute e i residui della configurazione locale per recuperare spazio su disco e mantenere lo stato coerente."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: it
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Pulizia

La pulizia rimuove lo stato che non corrisponde più a una risorsa attiva. Due comandi coprono due ambiti, e ciascuno funziona senza l'altro. Entrambi applicano le modifiche per impostazione predefinita, quindi esegui prima `--dry-run`. Una simulazione non scrive nulla, né sulla macchina né nella configurazione.

| Comando | Pulisce |
|---|---|
| `rdc machine prune <machine>` | Artefatti del datastore sulla macchina, e facoltativamente immagini di repository orfane o sconosciute |
| `rdc config prune` | Residui nella configurazione locale: cache dei certificati, archivi scaduti, riferimenti pendenti |

Gli snapshot nel chunk store non vengono eliminati da qui. Li pota il server secondo una [policy di retention](/it/docs/backup-restore-retention). Per recuperare spazio all'interno dei repository attivi, usa [`rdc repo trim`](/it/docs/repositories-storage#reclaim-space-with-trim).

## Pulizia della macchina

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

L'esecuzione di base pulisce ciò che i repository eliminati lasciano indietro: directory di mount vuote, file di lock obsoleti, snapshot di esecuzioni di backup interrotte, sandbox VS Code orfane, catene firewall orfane e voci `authorized_keys` SSH orfane di repository non più attivi. Alcune categorie ne scoprono altre, quindi una seconda esecuzione intercetta la cascata. Un datastore pulito chiude la simulazione con `No orphaned resources found. Datastore is clean.`

### Eliminare le immagini dei repository

Due flag facoltativi eliminano anche le immagini dei repository. Entrambi controllano prima: un repository montato o in esecuzione sulla macchina viene segnalato e saltato, e `--force-delete-mounted` lo scavalca.

- `--orphaned-repos` è grossolano. Elimina ogni immagine che nessun file di configurazione in `~/.config/rediacc/` nomina, compresi i fork creati da altri strumenti.
- `--prune-unknown` è chirurgico, ed è la scelta per la pulizia di routine. Elimina solo le immagini che non sono in nessuno di quei file di configurazione e non portano alcun contrassegno di fork nello specchio di stato della macchina.

Un'immagine nominata da una configurazione non viene mai eliminata, e nemmeno l'immagine da cui discende un fork presente in una configurazione. Per rimuovere una tale immagine genitore, elimina prima i suoi fork: l'esecuzione li nomina. L'immagine di un repository eliminato viene rimossa solo sulla macchina su cui è stato eliminato. Su un'altra macchina rimane, qualunque cosa dicano `--force` o `--grace-days`, e l'esecuzione indica il comando che la elimina lì: `rdc repo admin orphan delete <guid>@<machine>`. Lo stesso vale quando la voce archiviata non dice dove il repository è stato eliminato. `--force` pone solo fine al periodo di tolleranza delle immagini archiviate. Non salta alcuna domanda. Di una configurazione memorizzata sul server account vengono letti sia la copia del server sia il file locale, quindi conta anche una modifica locale non ancora caricata. Una configurazione che non si riesce a leggere fa rifiutare l'esecuzione, anche con `--force`, e il comando termina con un codice diverso da zero.

Subito prima di ogni eliminazione, la macchina e tutte le configurazioni vengono rilette. Un'immagine che nel frattempo è stata montata, ripristinata o registrata viene saltata, e l'esecuzione ne dice il motivo. Se a metà esecuzione una configurazione non si riesce più a leggere, l'esecuzione si ferma, riporta che cosa ha eliminato e che cosa ha lasciato, anche in JSON, e termina con codice 1.

Nella console web, e tramite `rdc serve`, un'esecuzione legge una sola configurazione. Elenca le immagini che quella configurazione stessa ha archiviato e non ne elimina nessuna. Per eliminarle, esegui il comando con `rdc` su un computer.

### Eliminare le immagini sconosciute con `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Un repository creato prima dell'esistenza dello specchio di stato e non rimontato da allora compare come `unknown` in `rdc repo list -m`, qualunque cosa sia. Esamina la simulazione prima di eliminare.

L'avvio di un fork con `rdc repo up` registra che si tratta di un fork, e `--prune-unknown` non elimina mai un fork registrato. In questo modo si può avviare solo un repository che una configurazione nomina. Un repository originale è protetto solo da una configurazione che questo computer può leggere. Quando un'immagine nell'elenco appartiene a una configurazione su un altro computer, non eseguire qui il comando senza `--dry-run`: l'esecuzione può eliminare quell'immagine.

L'esecuzione elenca il GUID, la dimensione e l'età di ogni immagine e le configurazioni che ha letto. Le configurazioni su altri computer non sono comprese, quindi un'immagine usata da una di loro può comparire nell'elenco.

### Rimuovere ciò che i push hanno conservato

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Un push verso un'altra macchina conserva una copia dell'immagine su entrambe le macchine, così il push successivo invia solo la differenza. `--push-bases` elenca queste copie e non rimuove nient'altro. Viene rimossa solo una copia che lo è con certezza: la macchina o una configurazione ha traccia del push. Una copia che qualcuno ha aperto come applicazione rimane, e così tutto ciò di cui l'esecuzione non è sicura. Prima elenca lo spazio e chiede conferma. Il push successivo di queste applicazioni invia una volta l'immagine intera. Un'IA e un'esecuzione nella console web ottengono solo l'elenco. Un repository eliminato porta con sé le sue copie su entrambe le macchine e indica quelle che una macchina ha conservato. `--push-bases` le rimuove in seguito.

## Pulizia della configurazione

`rdc config prune` agisce solo sul file di configurazione locale, senza SSH. Pulisce tre gruppi:

1. **Voci della cache dei certificati** il cui repository, macchina o GUID non è più nella configurazione.
2. **Repository archiviati scaduti**, eliminati da più di 90 giorni, quando un'altra voce della configurazione ha la stessa chiave del disco. Una voce che contiene l'unica copia di una chiave del disco resta, per quanto sia vecchia, e il comando la nomina. Le voci più recenti vengono riportate con i giorni rimanenti.
3. **Riferimenti pendenti**: una macchina associata a una strategia che non esiste più, e filtri di strategia che nominano un repository che non esiste più. Un repository nell'elenco `--include` di una strategia di backup viene tolto solo quando è stato eliminato, oppure dopo una domanda, perché un'applicazione che è stata rinominata perderebbe il suo backup. Quando il suo nuovo nome è certo, l'elenco lo segue. L'ultimo nome di un elenco resta sempre, perché un elenco vuoto significa tutti gli originali.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Effetto |
|------|--------|
| `--purge-archived` | Elimina ogni repository archiviato con la sua chiave del disco, a prescindere dall'età. I backup di questi repository non si potranno più aprire. Il comando li elenca uno per uno, contrassegna le uniche copie di una chiave e chiede a una persona di digitare il numero di record. Gli agenti vengono rifiutati |
| `--orphan-repos` | Sposta nell'archivio le voci di repository che non sono collocate su nessuna macchina. Ognuna conserva la sua chiave del disco e i segreti del repository. Un'IA lo fa solo con l'approvazione di una persona. Esegui prima `rdc config reconcile` |
| `--gone-machine-repos` | Archivia le voci collocate su una macchina non più presente nella configurazione. Seleziona solo questo gruppo |

Risorse attive, credenziali, il blocco dell'account e gli host noti non vengono mai toccati.

## Sicurezza

- **Più configurazioni.** Entrambi i flag leggono ogni file di configurazione sul computer, quindi un repository in `production.json` sopravvive a una pulizia eseguita contro `staging.json`. Una configurazione obsoleta perde questa protezione.
- **Voci archiviate.** Un repository rimosso con `--archive-config` può essere ripristinato con `rdc repo admin archive restore <guid>`. Dopo 90 giorni entrambi i comandi di pulizia eliminano la voce, a meno che non contenga l'unica copia della sua chiave del disco. Una voce del genere sparisce solo quando una persona la elimina definitivamente con `rdc repo admin archive purge <guid>`.
- **Periodo di tolleranza delle immagini.** Entrambi i flag lasciano l'immagine di un repository archiviato, sulla macchina su cui è stato eliminato, per 7 giorni, a meno che non si passi `--force`. `--grace-days` prevale su `defaults.pruneGraceDays`, che prevale su 7. Imposta il valore predefinito con `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Non accorcia i 90 giorni. Quando gli orologi del computer e della macchina differiscono, conta l'orologio che è più indietro.
- **Macchine e datastore interi.** `rdc machine deprovision` e `rdc datastore delete` vengono rifiutati se al loro interno c'è un'immagine che la configurazione attuale non nomina, finché vi è ancora conservata un'app eliminata, o quando non si riesce a elencare le immagini. `--force` non cambia questo. Una macchina che non esiste più o non risponde più si rimuove dalla configurazione con `rdc machine remove`, che non distrugge nulla.

## Correlati

- [Retention e storage](/it/docs/backup-restore-retention)
- [Repository](/it/docs/repositories)
- [Download dei backup](/it/docs/backup-download)
