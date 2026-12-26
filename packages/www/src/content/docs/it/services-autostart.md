---
title: "Avvio automatico al boot"
description: "Monta i repository e avvia i loro servizi automaticamente quando una macchina si avvia."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: it
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Avvio automatico al boot

Senza l'avvio automatico, dopo il riavvio di una macchina i repository vanno montati e avviati a mano. Con l'avvio automatico attivo, la macchina monta il repository, avvia il suo daemon Docker ed esegue `up()` al boot. Allo spegnimento esegue `down()`, ferma i daemon e chiude i volumi cifrati.

Attivare l'avvio automatico memorizza un file chiave del repository sul disco della macchina. Chiunque abbia l'accesso root alla macchina può allora montare il repository senza la chiave del disco. Valuta questo aspetto rispetto al modello di minaccia prima di procedere.

## Attivare e disattivare

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

La chiave del disco continua a funzionare mentre l'avvio automatico è attivo. Disattivarlo rimuove la chiave memorizzata.

## Dopo un trasferimento tra macchine

Dopo `repo push`, `repo pull` o una migrazione, il file chiave sulla nuova macchina non corrisponde più. Quando l'avvio automatico è attivo, `rdc repo up` lo rileva e rigenera il file chiave, stampando `Refreshing keyfile credential for <guid>`. La chiave del disco non viene mai modificata. Quando l'avvio automatico è disattivato il controllo viene saltato, e un errore non blocca il deploy.

## Ripristino dopo il boot

Un reconciler periodico ripristina i repository che si fermano dopo il boot. Vedi [Avvio automatico e ripristino](/it/docs/autostart-recovery).

## Correlati

- [Servizi](/it/docs/services)
- [Avvio automatico e ripristino](/it/docs/autostart-recovery)
- [Repository](/it/docs/repositories)
