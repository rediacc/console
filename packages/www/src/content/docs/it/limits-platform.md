---
title: Sistemi supportati e limiti dei checkpoint
description: "Sistemi operativi supportati e requisiti del kernel."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: it
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Sistemi supportati e limiti dei checkpoint

Le macchine remote devono eseguire uno dei sistemi testati in CI qui sotto e un kernel **6.1 o successivo**. La configurazione rifiuta i kernel più vecchi con un errore chiaro. L'elenco coincide con [Requisiti](/it/docs/requirements).

## Sistemi operativi supportati

| SO | Versione minima | Kernel predefinito |
|---|---|---|
| Ubuntu | 24.04 LTS (consigliata) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Il kernel 6.1 porta miglioramenti allo storage importanti per datastore di grandi dimensioni, ed è richiesto per l'isolamento di rete che separa i repository. Rocky Linux 10 e RHEL 10 non sono supportati, perché il loro kernel standard è distribuito senza un modulo di storage necessario a Rediacc. Oracle Linux 10 funziona perché il suo Unbreakable Enterprise Kernel lo include.

Tutti e cinque i sistemi offrono le funzionalità del kernel necessarie a Rediacc, tra cui cgroups v2. Landlock è obbligatorio: Rediacc rifiuta shell e trasferimenti con chiave del repository quando il controllo della sandbox non lo riporta come disponibile. Quattro sistemi attivano Landlock per impostazione predefinita. Oracle Linux 10 richiede di aggiungerlo all'elenco `lsm=` di avvio. Vedi [Requisiti](/it/docs/requirements).

## Limiti di checkpoint e ripristino

`--checkpoint` non è accettato in questa versione. L'app si avvia dal suo disco. [Regole della migrazione live](/it/docs/rules-of-rediacc-criu) spiega cosa significa per un'app.

## Correlati

- [Requisiti](/it/docs/requirements)
- [Limiti e quote](/it/docs/limits)
