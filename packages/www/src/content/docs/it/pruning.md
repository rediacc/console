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
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Pulizia

La pulizia rimuove lo stato che non corrisponde più a una risorsa attiva. Due comandi coprono due ambiti, e ciascuno funziona senza l'altro. Entrambi applicano le modifiche per impostazione predefinita, quindi esegui prima `--dry-run`.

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

- `--orphaned-repos` è grossolano. Elimina ogni immagine assente da tutti i file di configurazione in `~/.config/rediacc/`, compresi i fork creati da altri strumenti.
- `--prune-unknown` è chirurgico, ed è la scelta per la pulizia di routine. Elimina solo le immagini che non sono in alcuna configurazione e non portano alcun contrassegno di fork nello specchio di stato della macchina.

### Fase 3: `--prune-unknown` (chirurgico)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Un repository creato prima dell'esistenza dello specchio di stato e non rimontato da allora compare come `unknown` in `rdc repo list -m`, qualunque cosa sia. Esamina la simulazione prima di eliminare.

## Pulizia della configurazione

`rdc config prune` agisce solo sul file di configurazione locale, senza SSH. Pulisce tre gruppi:

1. **Voci della cache dei certificati** il cui repository, macchina o GUID non è più nella configurazione.
2. **Repository archiviati scaduti**, eliminati da più di 90 giorni. Le voci più recenti vengono conservate e riportate con i giorni rimanenti, perché ognuna contiene la chiave del disco che apre i backup del suo repository.
3. **Riferimenti pendenti**: una macchina associata a una strategia che non esiste più, e filtri di strategia che nominano un repository che non esiste più.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Effetto |
|------|--------|
| `--purge-archived` | Elimina ogni repository archiviato con la sua chiave del disco, a prescindere dalla tolleranza. I backup di questi repository non si potranno più aprire. Chiede prima conferma e rifiuta gli agenti |
| `--orphan-repos` | Rimuove le voci di repository collocate su nessuna macchina. Le loro credenziali vanno perse per sempre, quindi esegui prima `rdc config reconcile` |
| `--gone-machine-repos` | Archivia le voci collocate su una macchina non più presente nella configurazione. Seleziona solo questo gruppo |

Risorse attive, credenziali, il blocco dell'account e gli host noti non vengono mai toccati.

## Migrazione: riempimento dello specchio di stato

Lo specchio alla base di `--prune-unknown` viene scritto al momento del fork e a ogni salvataggio dello stato del repository, quindi un repository legacy mai rimontato non ne ha uno. Il riempimento è un'attività dell'operatore sulla macchina: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Sicurezza

- **Più configurazioni.** `--orphaned-repos` legge ogni file di configurazione, quindi un repository in `production.json` sopravvive a una pulizia eseguita contro `staging.json`. Una configurazione obsoleta perde questa protezione.
- **Voci archiviate.** Un repository rimosso con `--archive-config` può essere ripristinato con `rdc repo admin archive restore <guid>` per 90 giorni, il tempo per cui si conservano i suoi backup. Poi entrambi i comandi di pulizia eliminano la voce.
- **Periodo di tolleranza delle immagini.** `rdc machine prune --orphaned-repos` lascia sulla macchina l'immagine di un repository archiviato per 7 giorni. `--grace-days` prevale su `defaults.pruneGraceDays`, che prevale su 7. Imposta il valore predefinito con `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Non accorcia i 90 giorni.

## Correlati

- [Retention e storage](/it/docs/backup-restore-retention)
- [Repository](/it/docs/repositories)
- [Download dei backup](/it/docs/backup-download)
