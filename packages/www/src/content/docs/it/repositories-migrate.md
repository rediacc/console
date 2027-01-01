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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

Un'app si sposta insieme ai suoi fork. Prima vengono copiati tutti, mentre sono in esecuzione. Poi ciascuno si ferma, si sposta e si avvia da solo, per prima l'app. Quando il disco è cifrato e la configurazione non ne contiene la password, la password viene chiesta prima che venga copiato qualcosa.

Entrambe le macchine hanno bisogno di una versione di Rediacc che conosce questo spostamento. Quando una ha una versione più vecchia, non viene copiato nulla, e il comando nomina la macchina da aggiornare: `rdc machine setup <machine>`.

## Il vecchio disco

La vecchia macchina conserva il disco di ogni app per almeno 7 giorni dal suo avvio sulla nuova macchina. Il disco resta più a lungo quando nel frattempo la vecchia macchina è spenta, perché contano solo le ore in cui è accesa. Nulla si avvia da quel disco. `rdc repo deleted list` lo mostra con la sua scadenza. Con `--keep-source` resta finché una persona non lo elimina, davanti a un terminale: `rdc repo delete my-app@server-1 --now`.

Per riportare indietro l'app con tutto ciò che è stato scritto da allora, usa lo stesso comando in senso inverso. È possibile da subito. Finché il vecchio disco c'è, viaggiano solo le differenze:

```bash
rdc repo migrate my-app --to server-1
```

Per questa operazione il vecchio disco viene solo letto. Mantiene la propria scadenza, quindi la vecchia macchina ha allora due dischi dell'app: quello in uso e quello più vecchio. `rdc repo deleted list` li nomina entrambi. Una persona davanti a un terminale elimina quello più vecchio con `rdc repo delete my-app@server-1 --old-disk`. Fino ad allora l'app non può essere eliminata né spostata di nuovo.

Per riprendere il vecchio disco così com'è, senza ciò che è stato scritto da allora, elimina prima l'app sulla nuova macchina, in modo che non ci siano mai due copie di essa che ricevono nuovi dati, e poi recupera il vecchio disco:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Un'app che ha dei fork va nominata con il suo tag nell'eliminazione, qui `my-app:latest@server-2`.

## Quando uno spostamento si interrompe

Il comando dice dove si trovano l'app e ogni fork: sulla vecchia macchina, sulla nuova, oppure fermo a metà strada con i dati completi. Accanto a ciascuno c'è il comando che fa proseguire. Nella maggior parte dei casi è di nuovo lo stesso `rdc repo migrate`, che interroga entrambe le macchine e continua da dove lo spostamento si era fermato. `rdc repo status my-app` indica anche uno spostamento ancora aperto, con entrambe le strade per proseguire: il comando che lo porta a termine e quello che vi rinuncia.

Per rinunciare a uno spostamento mentre l'app è ancora sulla vecchia macchina, indica la stessa destinazione con `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

L'app resta dov'è, e la copia in attesa sulla destinazione viene eliminata. Il comando dice anche quali, tra l'app e i suoi fork, sono in esecuzione. Uno spostamento che si interrompe lascia fermo ciò che era fermo prima. Subito dopo un'interruzione è possibile che la macchina stia ancora riavviando l'app: il comando chiede allora di ripeterlo tra qualche minuto. Quando lo spostamento è andato più avanti, la rinuncia viene rifiutata, e viene indicato il comando che porta a termine lo spostamento. `--abandon` funziona anche per un'app che nel frattempo è stata eliminata sulla sua vecchia macchina. Solo una persona può rinunciare a uno spostamento del genere, e solo finché la vecchia macchina dimostra di avere ancora l'intero disco.

![Migrazione live del repository](/img/repo-migrate-flow.svg)

## Opzioni

| Opzione | Descrizione |
|---|---|
| `--to <place>` | Macchina o cluster di destinazione |
| `--provision <provider>` | Esegue prima il provisioning della destinazione tramite un provider cloud, per esempio `hetzner` o `linode` |
| `--checkpoint` | Non è accettato in questa versione. L'app si avvia dal suo disco |
| `--bwlimit <limit>` | Limite di trasferimento, per esempio `12.5M`, `12Mi` o `100Mbps` |
| `--skip-dns` | Lascia invariati i record DNS |
| `--keep-source` | Conserva il vecchio disco finché una persona non lo elimina. Senza questa opzione viene rimosso dopo almeno 7 giorni |
| `--abandon` | Rinuncia a uno spostamento che si è interrotto, mentre l'app è ancora sulla vecchia macchina |
| `--delta-base <guid>`, `--strategy <strategy>` | Controllo avanzato del delta del cutover. Vedi il [trasferimento delta](/it/docs/repo-branching-delta) |

## Push o migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operazione | Copia | Spostamento |
| Origine in seguito | Invariata | Fermata, il suo disco conservato per almeno 7 giorni, o con `--keep-source` finché una persona non lo elimina |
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
