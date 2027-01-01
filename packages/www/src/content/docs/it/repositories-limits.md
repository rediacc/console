---
title: "Limiti di risorse del repository"
description: "Limita la memoria, la CPU, l'I/O su disco e il numero di processi di un repository, e dagli un volume in RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: it
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limiti di risorse del repository

Per impostazione predefinita un repository non ha alcun limite di memoria, CPU o I/O, quindi un repository molto attivo può sottrarre risorse all'host e a ogni altro repository che ospita. Un limite vincola il repository nel suo insieme: i suoi container, i suoi `up()` e `down()` del Rediaccfile e il suo volume in RAM.

## Impostare i limiti

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Significato |
|---|---|
| `--memory-max` | Tetto di memoria (`10G`). Al tetto, uno dei container del repository viene terminato per OOM e nulla fuori dal repository |
| `--memory-high` | Soglia di rallentamento sotto il tetto, oltre la quale la memoria viene recuperata con più decisione |
| `--cpu-max` | Tetto di CPU in core (`4`, `2.5`) o in percentuale (`250%`) |
| `--io-max` | Tetto del disco: qualsiasi sottoinsieme di `rbps=`, `wbps=` (byte al secondo), `riops=`, `wiops=` (operazioni al secondo) |
| `--pids-max` | Tetto dei processi |
| `--ram-volume` | Dimensione del volume in RAM (vedi sotto) |
| `--clear-limits` | Rimuove ogni limite e il volume in RAM |
| `--force` | Consente un tetto di memoria inferiore all'uso attuale del repository |

- Il valore `max` rimuove un singolo limite, per esempio `--memory-max max` o `--io-max wbps=max`.
- Una modifica si applica al repository in esecuzione senza riavvio.
- Quando il tetto viene raggiunto, viene terminato solo il container che contiene il processo più grande. Gli altri container e tutti gli altri repository continuano a funzionare.
- `rdc machine status` mostra l'uso di memoria rispetto al tetto, le terminazioni OOM e il volume in RAM, e nomina ogni repository senza un tetto di memoria.

## Chi può cambiare i limiti

Né i container del repository, né il suo Rediaccfile, né le sue sessioni di terminale possono leggere o modificare i limiti. Un agente IA che modifica i limiti di un repository grand richiede `REDIACC_ALLOW_GRAND_REPO`, come per una concessione di percorso. Per un fork non serve nulla.

Un fork eredita i limiti e il volume in RAM del genitore, quindi il fork di un repository con limiti non gira mai senza limiti.

## Volume in RAM

`--ram-volume 8G` dà al repository un disco in RAM in `.ram` all'interno del suo mount. Un container vi collega un percorso come per qualsiasi percorso del repository, per esempio `./.ram/data:/var/lib/data`.

Le sue pagine contano nel tetto di memoria, quindi il tetto deve restare di almeno 1 GB sopra la dimensione del volume. `--memory-max 10G --ram-volume 8G` è accettato, e `--memory-max 8G --ram-volume 8G` viene rifiutato.

| Evento | Cosa si perde |
|---|---|
| `repo down --unmount`, riavvio pianificato | Tutto ciò che `down()` non salva |
| Crash, perdita di alimentazione, riavvio imprevisto | Tutto dall'ultimo `down()` |
| Backup o fork | Il volume non fa parte dell'immagine. L'`up()` di un fork ripristina dall'ultimo salvataggio del genitore |

Finché il volume è montato, `up()` e `down()` ricevono `REDIACC_RAM_DIR`. Lo schema: in `up()`, ripristina i dati salvati in `$REDIACC_RAM_DIR` solo quando `$REDIACC_RAM_DIR/.restored` manca, poi crea quel marcatore. In `down()`, ferma i servizi, poi copia i dati in una directory salvata nel repository.

## Egress dei fork

`--egress <policy>` imposta cosa un fork può raggiungere in rete: `none`, `registry`, `open`, oppure un elenco di host separati da virgole. Le immagini di un fork vengono scaricate dal suo daemon Docker, da registry di container noti, con qualsiasi policy tranne `none`. `--egress-shells bound|exempt` sceglie se le shell del terminale e di VS Code seguono quella policy.

Un fork a cui nessuno ha assegnato una policy ha `registry`: il fork stesso non raggiunge nulla all'esterno, e solo il suo daemon Docker scarica le immagini. Per permettere a un fork di collegarsi verso l'esterno, indica gli indirizzi che gli servono: `rdc repo policy set orders:test --egress api.example.com`. Un programma nel fork che interroga da sé un registry ha bisogno che lì ci sia anche l'host di quel registry. Un fork può comunque risolvere i nomi tramite i name server della sua macchina, e può leggere le metriche della macchina con un token. `--egress none` mette fine anche alla risoluzione dei nomi.

Un fork contiene i dati e le password reali dell'app, quindi conta chi può aprire la sua rete:

| Cosa | Una persona davanti a un terminale | Un agente IA, uno script |
|---|---|---|
| Singoli nomi e singoli indirizzi per i container | Sì | Sì, fino a 16, a meno che una persona abbia impostato `none` |
| L'intera Internet (`open`) o un intervallo come `10.0.0.0/8` | Sì | No |
| Internet per il proprio terminale (`--egress-shells exempt`) | Sì | Sì |
| Lasciare in esecuzione mailer, pianificazioni e worker (`--workers run`) | Sì | No |
| Chiudere la rete, trattenere i worker | Sì | Sì |

Un agente può anche indicare l'indirizzo di un servizio di posta reale. `rdc repo policy get orders:test` e `rdc machine status <machine>` mostrano chi ha indicato quale indirizzo, e quando.

Un singolo nome deve essere il nome di un solo host: `com`, `github.io` o `127.1` vengono rifiutati a un agente. Un nome indicato da un agente apre al massimo 32 indirizzi pubblici e viene risolto di nuovo ogni pochi minuti. La policy lavora sugli indirizzi. Un nome dietro un front end condiviso, come una CDN, apre anche gli altri siti presenti lì.

Un fork non raggiunge nemmeno il resto della propria macchina: né un altro repository, né il router, né un server di posta dell'host. Un'app che chiama il proprio nome pubblico, per esempio una pagina di accesso su `auth-test.example.com`, ha bisogno di quel nome nella policy. Se il nome porta a questa macchina e lo ha indicato un agente, si aprono solo le porte 80 e 443. Una macchina dietro un proprio router (NAT) non conosce il suo indirizzo pubblico, quindi lì si apre ogni porta di quell'indirizzo. Il fork può allora usare tutto ciò che qualsiasi app su questa macchina offre al pubblico sul web, compresa l'app reale.

La policy riguarda i container. Il terminale del fork ha un'impostazione propria: `--egress-shells bound`, che è il valore predefinito, lo tiene sotto la stessa policy. Lasciala così quando un agente IA lavora nel fork.

Un container in un fork usa `--network host` o `none`. Le altre reti Docker vengono rifiutate finché la rete del fork è limitata.

## I worker nei fork

Un fork trattiene i servizi che inviano posta, eseguono pianificazioni o elaborano una coda. `renet compose up` li lascia fuori, e Docker rifiuta ogni altro avvio di uno di essi. Se un `up()` ha bisogno di uno di loro, per esempio con `renet compose exec worker`, fallisce e nomina il servizio. Un comando a sé stante viene comunque eseguito nell'immagine di un worker, come una migrazione: `renet compose run worker bin/migrate`. Un servizio viene riconosciuto in due modi:

- Ha l'etichetta `rediacc.park`.
- Il suo nome contiene come parola intera una di queste: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Contano anche un plurale o un numero dopo la parola, come in `mail-worker-2` o `webhooks`. Conta anche `mail` seguito da un'altra parola, come in `mail-sender`. Una parte di parola non conta: `micronaut` resta in esecuzione.

Un servizio non riconosciuto non viene trattenuto, anche se invia posta da sé. Dagli l'etichetta `rediacc.park` per indicarlo. Al contrario, un servizio che ha solo il nome di un worker, per esempio un message broker chiamato `queue`, ha bisogno dell'etichetta `rediacc.park: none` per avviarsi.

`rdc repo policy set orders:test --workers run` li lascia girare in quel solo fork a partire dal suo prossimo avvio, e `--workers held` li trattiene di nuovo. La sua rete resta come dice la sua policy, quindi un mailer che gira con `registry` non raggiunge comunque alcun server di posta. Solo una persona davanti a un terminale può ordinare `run`. Il comando rifiuta un agente IA, uno script e `--yes`.

Su un cluster Kubernetes, l'avvio successivo riattiva i CronJob e i worker che Rediacc aveva fermato. Un CronJob sospeso da qualcun altro resta sospeso, e il comando lo nomina. La policy di rete di un fork non copre un cluster: `--egress` non ha effetto sui suoi pod.

| Cosa succede al fork | La sua policy di rete e i suoi worker |
|---|---|
| Ne viene fatto di nuovo un fork, o viene inviato con push a un'altra macchina | La nuova copia parte con `registry` e `held` |
| Viene spostato con `rdc repo migrate` | Entrambi lo seguono. Quando non è una persona a ordinare lo spostamento, i worker restano trattenuti e una rete aperta non lo segue. Se una persona ha impostato uno di essi su ciascuna delle due macchine, vale l'impostazione più restrittiva |
| Viene promosso | L'app è un originale ed esegue i suoi worker. I suoi vecchi dati diventano un fork con `registry` e `held` |

## Fork creati con una versione precedente

Un fork creato con una versione precedente non ha ancora una policy, e qualcuno può lavorarci ogni giorno. Quando una macchina viene aggiornata, ogni fork viene esaminato una volta:

| Il fork in quel momento | Cosa succede |
|---|---|
| È in esecuzione | Resta com'è: aperto, con i suoi worker |
| Un crash o un riavvio lo ha fermato, e ha l'avvio automatico | Lo stesso |
| È fermo | Riceve `registry` e `held` al prossimo avvio, che segnala che prima era aperto |
| È fermo, e la sua licenza o la sua registrazione sulla macchina dice che è un'app | Niente, a meno che la sua immagine mostri che è stato copiato dall'app. `rdc` lo nomina e chiede al suo prossimo avvio da un terminale |

Una macchina che si riavvia non esamina nulla. Un fork che si avvia da solo gira come prima finché `rdc` non lavora di nuovo con quella macchina.

Finché una persona non decide su un fork di questo tipo, `rdc machine status` e `rdc repo list` lo nominano. Decidi una volta:

- `rdc repo policy set orders:test --egress open --workers run` lo tiene aperto.
- `rdc repo policy set orders:test --egress registry --workers held` lo sigilla.

## Fork o app ripristinata

Di un repository creato con `rdc repo fork` si sa che è un fork. Un backup ha lo stesso aspetto, sia che diventi una copia sia che diventi l'app stessa. Una copia parte limitata, come un fork, e il backup di un fork diventa sempre una copia. Per il backup di un'app, `rdc backup restore` controlla prima se l'app è ancora sulla sua macchina:

| L'app è | In un terminale | In uno script |
|---|---|---|
| Ancora sulla sua macchina | Viene chiesto. Invio significa una copia | Una copia, così nulla invia la sua posta due volte |
| Non più presente | Viene chiesto. Invio significa l'app stessa | L'app stessa |
| Su una macchina che non risponde | Viene chiesto. Invio significa l'app stessa | L'app stessa, con un avviso |

`--lineage fork` o `--lineage original` lo dice in anticipo. Quando la macchina non risponde, la console web chiede questa scelta, e un agente IA viene rifiutato. Un agente IA può dire solo `fork`. L'app stessa parte con la rete aperta e con tutti i suoi worker.

Un repository che in precedenza è stato ripristinato o caricato in un tag di un'app esistente, per esempio `orders:old`, può essere l'una o l'altra cosa. Finché qualcuno non dice che cos'è, mantiene la sua rete e i suoi worker, e ogni avvio stampa un avviso. Dillo una volta:

- `rdc repo policy set orders:old --lineage original` per un'app reale.
- `rdc repo policy set orders:old --lineage fork` per una copia.

Solo una persona davanti a un terminale può dirlo. Il comando rifiuta un agente IA, uno script e `--yes`, e in quel caso non cambia nulla. Dichiararlo una copia permette anche agli agenti IA di modificarlo o eliminarlo come qualsiasi altro fork, quindi il comando chiede prima di farlo.

Prima di allora, una persona può anche limitare la sua rete con `--egress`. Ciò che è stato impostato per un fork resta in vigore quando una macchina ne perde la registrazione: un fork che tratteneva i suoi worker continua a trattenerli.

`rdc machine status <machine>` mostra la policy di ogni fork, se i suoi worker girano, e chi lo ha stabilito e quando. Nomina ogni repository che aspetta ancora una risposta. Queste regole valgono per ciò che viene ordinato tramite `rdc`. Chi è root sulla macchina non ne è vincolato, quindi l'accesso root spetta solo a chi può decidere su questo.

## Correlati

- [Repository](/it/docs/repositories)
- [Storage e dimensionamento](/it/docs/repositories-storage)
- [Servizi](/it/docs/services)
