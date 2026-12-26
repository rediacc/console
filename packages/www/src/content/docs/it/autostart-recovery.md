---
title: "Avvio automatico e ripristino"
description: "Come l'avvio automatico porta su i repository al boot, come il reconciler periodico ripristina i repository che si fermano in seguito e come ispezionare lo stato del ripristino."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: it
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Avvio automatico e ripristino

Un repository con l'avvio automatico attivo si avvia da solo al boot. Se si ferma in seguito, un reconciler periodico lo riporta su, senza richieste e senza riavvii manuali. L'attivazione e la disattivazione dell'avvio automatico sono descritte in [Servizi: avvio automatico al boot](/it/docs/services-autostart).

## Come funziona l'avvio automatico

Attivando l'avvio automatico si aggiunge un keyfile casuale come secondo metodo di sblocco sul volume cifrato del repository, così la macchina lo monta senza la chiave del disco. La chiave del disco continua a funzionare invariata. Al boot, l'unità `rediacc-autostart.service` monta ogni repository con avvio automatico, avvia il suo daemon Docker ed esegue l'hook `up()` del Rediaccfile. Allo spegnimento esegue `down()`, ferma Docker e chiude i volumi.

> **Nota di sicurezza:** il keyfile apre il repository senza la chiave del disco. Chiunque abbia i privilegi di root sulla macchina può montare i repository con avvio automatico. Valuta questo aspetto rispetto al modello di minaccia prima di attivare l'avvio automatico su repository sensibili.

Un repository creato prima dell'introduzione dello sblocco rapido con keyfile paga una derivazione della chiave di diversi secondi a ogni mount. Convertirlo è un'attività dell'operatore sulla macchina, con il repository smontato.

## Il reconciler periodico

L'avvio automatico al boot viene eseguito una volta per boot, e il watchdog del router riavvia solo i container all'interno di un repository montato con un daemon Docker in esecuzione. Il reconciler copre il resto. L'unità `rediacc-autostart-reconcile.timer` scatta circa ogni 3 minuti e controlla ogni repository con avvio automatico:

1. Il volume è montato?
2. Il suo daemon Docker è in esecuzione?
3. Sono attivi i suoi servizi?

Quando un controllo fallisce, il reconciler monta il volume, avvia il daemon ed esegue `up()`, usando il keyfile. Vengono saltati i repository integri, quelli appartenenti a un [backup a freddo](/it/docs/backup-restore-cold) in corso e quelli nella loro finestra di back-off.

| Livello | Gestisce |
|-------|---------|
| Watchdog del router | Un container andato in crash all'interno di un repository integro |
| Reconciler | Un repository il cui volume o daemon Docker è scomparso |

## Back-off e marcatori di errore

Un repository che non riesce a ripristinarsi viene ritentato con ritardi crescenti.

| Numero di errori | Attesa prima del tentativo successivo |
|---------------|------------------------------|
| 1 | 1 minuto |
| 2 | 2 minuti |
| 3 | 5 minuti |
| 4 | 15 minuti |
| 5 | 30 minuti |
| 6 e oltre | 60 minuti |

Dopo 5 errori consecutivi, il reconciler scrive un file marcatore e registra un errore nel log. Il marcatore sopravvive alla rotazione dei log e indica che il repository richiede l'attenzione dell'operatore. Il ripristino automatico continua, con un tentativo ogni 60 minuti. Un ripristino riuscito rimuove il marcatore.

Cause comuni:

- Una licenza del repository non attendibile o scaduta.
- Un keyfile eliminato, che non lascia alcun modo di montare senza la chiave del disco.
- Un Rediaccfile difettoso, per esempio con un errore di sintassi o un `up()` che fallisce sempre.

## Ispezionare il ripristino

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Ogni file marcatore prende il nome dal GUID di un repository. Associalo a un nome con `rdc repo list`. Dopo che la causa è stata risolta, il tentativo successivo avviene entro 60 minuti. Per riprovare al tick successivo del timer, elimina il marcatore e l'attesa salvata:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Correlati

- [Servizi: avvio automatico al boot](/it/docs/services-autostart)
- [Backup e ripristino](/it/docs/backup-restore)
