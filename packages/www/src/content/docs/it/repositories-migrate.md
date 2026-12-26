---
title: "Migrare un repository"
description: "Sposta un repository su un'altra macchina con un breve fermo, e ripulisci i residui dopo operazioni fallite."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: it
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# Migrare un repository

`rdc repo migrate` sposta un repository da una macchina a un'altra. La prima copia viene fatta mentre l'app è in esecuzione. Poi l'app si ferma, seguono le modifiche fatte nel frattempo, e si avvia sulla nuova macchina. Il fermo comprende lo spegnimento dell'app, quell'ultima copia e l'avvio sulla nuova macchina, di solito da pochi secondi a qualche minuto.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Come procede una migrazione

1. **Pre-copia.** Il trasferimento dei dati avviene mentre il repository continua a funzionare sull'origine.
2. **Cutover.** Il repository si ferma sull'origine, un passaggio finale sincronizza le modifiche rimaste e il repository parte sulla destinazione.
3. **Passaggio.** L'instradamento punta alla nuova macchina e il DNS viene aggiornato, a meno che non si passi `--skip-dns`.

Per impostazione predefinita le immagini di origine vengono eliminate quando lo spostamento riesce. Passa `--keep-source` per conservarle.

![Migrazione live del repository](/img/repo-migrate-flow.svg)

## Opzioni

| Opzione | Descrizione |
|---|---|
| `--to <place>` | Macchina o cluster di destinazione |
| `--provision <provider>` | Esegue prima il provisioning della destinazione tramite un provider cloud, per esempio `hetzner` o `linode` |
| `--checkpoint` | Per ora non è accettato. Sulla destinazione l'app riparte da zero dal suo disco |
| `--bwlimit <limit>` | Limite di trasferimento, per esempio `12.5M`, `12Mi` o `100Mbps` |
| `--skip-dns` | Lascia invariati i record DNS |
| `--keep-source` | Conserva le immagini di origine dopo uno spostamento riuscito |
| `--delta-base <guid>`, `--strategy <strategy>` | Controllo avanzato del delta del cutover. Vedi il [trasferimento delta](/it/docs/repo-branching-delta) |

## Push o migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operazione | Copia | Spostamento |
| Origine in seguito | Invariata | Rimossa a meno di `--keep-source` |
| Fermo | Nessuno | Breve cutover |
| Aggiornamento DNS | No | Sì, a meno di `--skip-dns` |
| Uso tipico | Backup, clone di staging | Sostituzione della macchina |

## Pulire i residui

Dopo aver eliminato dei repository o ripristinato da operazioni fallite, possono restare directory di mount orfane e file di lock. Mostra l'anteprima, poi rimuovili:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Vengono rimosse solo le risorse senza un'immagine di repository corrispondente, e le directory di mount non vuote non vengono mai rimosse. Vedi [Pulizia](/it/docs/pruning) per l'insieme completo di opzioni.

## Correlati

- [Repository](/it/docs/repositories)
- [Tutorial sulla migrazione live](/it/docs/tutorial-live-migration)
- [Guida alla migrazione](/it/docs/migration)
