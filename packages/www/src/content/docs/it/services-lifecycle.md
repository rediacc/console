---
title: "Ciclo di vita del Rediaccfile"
description: "Health check, classi di riparazione, timeout e ordine di arresto per le funzioni del Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: it
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Ciclo di vita del Rediaccfile

Oltre a `up()` e `down()`, un Rediaccfile può riportare lo stato di salute del repository e ripararlo. Ogni funzione ha un limite di tempo, e `down()` ha sempre la possibilità di terminare prima che i container si fermino. Le nozioni di base sono in [Servizi](/it/docs/services).

## Salute

`health()` riporta lo stato proprio del repository tramite il codice di uscita: `0` ok, `1` avviso, `2` errore, `75` ancora in avvio (un avviso). Viene eseguita da `rdc repo health`, `rdc machine health` e dal controllo di salute del deploy.

- Viene eseguita la `health()` di ogni Rediaccfile e conta il livello peggiore.
- Un repository in cui nessun Rediaccfile definisce `health()` riporta nessun controllo, mai integro.
- Un timeout è un errore per `rdc repo health` e `rdc machine health`. Il controllo di salute del deploy lo interpreta come ancora in avvio e riprova.

## Riparazione

`repair()` viene eseguita da `rdc repo repair`, e da `rdc machine repair` per un repository la cui `health()` non è ok. Parte solo quando la `health()` del proprio file non è ok, e dopo `health()` viene eseguita di nuovo. Una `repair()` fallita o scaduta è un errore. Un repository ancora in avvio va lasciato stare.

`repair()` riceve `REDIACC_HEALTH_LEVEL` (`warning` o `error`) e `REDIACC_HEALTH_OUTPUT` (la coda dell'output di `health()`). Una riga di commento dichiara quanto è sicura la funzione:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Classe | Chi la esegue |
|---|---|
| `auto-safe` | `rdc machine repair` e `rdc repo repair` la eseguono da sole |
| `auto-with-backup` | Viene eseguita solo con `--with-backup`, dopo uno snapshot riuscito |
| `operator-only` | Mai da sola. `rdc repo repair` chiede prima oppure accetta `--yes`, e `rdc machine repair` non la esegue mai |

Una `repair()` senza dichiarazione è `operator-only`. `window=only` limita l'esecuzione alla finestra di manutenzione della macchina (vedi [Monitoraggio](/it/docs/monitoring#repair)) a meno che non si passi `--window-override`. Quando più righe dichiarano una classe, vale la più restrittiva.

## Timeout

`up()` e `down()` hanno 10 minuti ciascuna. Cambia il valore con `--up-timeout` e `--down-timeout`, oppure con `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` e `RENET_REPAIR_TIMEOUT` sulla macchina. Un Rediaccfile può alzare un limite con una riga di commento:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Chiave | Predefinito | Tetto |
|---|---|---|
| `up` | 10 minuti | 60 minuti |
| `down` | 10 minuti | 15 minuti |
| `backup` | 30 secondi | 300 secondi |
| `health` | 30 secondi | 300 secondi |
| `repair` | 5 minuti | 30 minuti |

Una direttiva può solo alzare un limite e viene limitata al suo tetto, quindi un repository non può accorciare `down()` fino a farla terminare forzatamente. Le chiavi sconosciute vengono ignorate con un avviso. A un timeout la funzione viene invitata a fermarsi, poi terminata forzatamente 10 secondi dopo.

## Ordine di arresto

Nessun container di un repository si ferma finché il suo `down()` non è terminato. Questo vale per `rdc repo down --unmount`, `machine converge`, il riavvio del servizio Docker del repository e lo spegnimento dell'host, e `down()` viene eseguita una volta per ogni arresto.

- Quando `down()` scade in un percorso che ne ha bisogno prima, come `repo down --unmount`, i container restano in esecuzione. `--force` prosegue comunque.
- Quando `down()` scade durante lo spegnimento dell'host o il riavvio di un servizio, viene terminata e l'arresto prosegue.
- Un crash del daemon Docker o dell'host, o un'interruzione di corrente, salta `down()`.

## Correlati

- [Servizi](/it/docs/services)
- [Avvio automatico e ripristino](/it/docs/autostart-recovery)
- [Monitoraggio](/it/docs/monitoring)
