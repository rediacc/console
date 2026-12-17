---
title: Sistemi supportati e limiti dei checkpoint
description: Sistemi operativi supportati, requisiti del kernel e vincoli di checkpoint e ripristino.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: it
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Sistemi supportati e limiti dei checkpoint

Le macchine remote devono eseguire uno dei sistemi testati in CI qui sotto e un kernel **6.1 o successivo**. La configurazione rifiuta i kernel più vecchi con un errore chiaro. L'elenco coincide con [Requisiti](/it/docs/requirements).

## Sistemi operativi supportati

| SO | Versione minima | Kernel predefinito |
|---|---|---|
| Ubuntu | 24.04 LTS (consigliata) | 6.8 |
| Debian | 13 (Trixie); funziona anche la 12 | 6.12 (6.1 su Debian 12) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Il kernel 6.1 porta miglioramenti allo storage importanti per datastore di grandi dimensioni, ed è richiesto per l'isolamento di rete che separa i repository. Rocky Linux 10 e RHEL 10 non sono supportati, perché il loro kernel standard è distribuito senza un modulo di storage necessario a Rediacc. Oracle Linux 10 funziona perché il suo Unbreakable Enterprise Kernel lo include.

Tutti e cinque i sistemi offrono le funzionalità del kernel necessarie a Rediacc, tra cui cgroups v2. Landlock è obbligatorio: Rediacc rifiuta shell e trasferimenti con chiave del repository quando il controllo della sandbox non lo riporta come disponibile. Quattro sistemi attivano Landlock per impostazione predefinita. Oracle Linux 10 richiede di aggiungerlo all'elenco `lsm=` di avvio. Vedi [Requisiti](/it/docs/requirements).

## Limiti di checkpoint e ripristino

La migrazione live con CRIU ha questi vincoli:

- **Esplicita.** Solo i container con l'etichetta `rediacc.checkpoint=true` vengono sottoposti a checkpoint. Database e servizi senza stato ripartono da zero al ripristino.
- **Kernel.** Linux 6.1 o successivo su entrambe le macchine.
- **Rete host.** Un container con configurazioni di rete personalizzate non può essere sottoposto a checkpoint.
- **Memoria.** Il checkpoint ha la dimensione della memoria residente del processo. Un processo che mette in cache 4 GB produce un checkpoint da 4 GB.
- **Connessioni TCP.** Le connessioni attive non vengono preservate. Il processo ripristinato vede socket chiusi e deve riconnettersi.
- **Fork live sulla stessa macchina.** `rdc repo fork <name> --tag <tag> --checkpoint` seguito da `rdc repo up` funziona mentre il genitore è in esecuzione. Ogni processo ripristinato viene reindirizzato dagli indirizzi del genitore a quelli propri del fork, e il primo riuso di una connessione TCP ripristinata fallisce comunque.

## Correlati

- [Requisiti](/it/docs/requirements)
- [Limiti e quote](/it/docs/limits)
