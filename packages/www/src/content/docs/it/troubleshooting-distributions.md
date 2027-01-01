---
title: "Risoluzione dei problemi: distribuzioni"
description: "Correggi i rifiuti di SELinux e AppArmor, gli errori del gestore di pacchetti e un modulo del kernel mancante sui sistemi operativi server supportati."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: it
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Risoluzione dei problemi: distribuzioni

Come server sono supportati Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 e Oracle Linux 10 ([Requisiti](/it/docs/requirements)). Differiscono per policy di sicurezza e gestore di pacchetti. La maggior parte delle configurazioni funziona senza modifiche; i casi qui sotto coprono le eccezioni.

## Rifiuti di SELinux

Fedora 43 e Oracle Linux 10 eseguono SELinux in modalità enforcing. La configurazione non installa alcuna policy personalizzata. Quando la configurazione fallisce con rifiuti di accesso, trovali nel registro di audit:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Se un rifiuto indica un percorso di file, riassegna l'etichetta con `restorecon -v /path` invece di disattivare SELinux. Per escludere o confermare temporaneamente SELinux come causa, esegui `sudo setenforce 0`, poi `sudo setenforce 1` quando la riassegnazione tiene.

## Rifiuti di AppArmor

Ubuntu 24.04 e openSUSE Leap 16.0 eseguono AppArmor. Quando un container viene bloccato, cerca il rifiuto:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Un servizio bloccato dal profilo può indicare `security_opt: [apparmor=unconfined]` nel suo file compose. A quel punto gira senza questa protezione, quindi fallo solo quando nient'altro funziona. Vedi [Regole di Rediacc](/it/docs/rules-of-rediacc).

## Errori del gestore di pacchetti

| SO | Errore | Soluzione |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Una cache è momentaneamente indietro. Riprova `apt-get update` dopo circa 15 secondi |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Metadati del repository obsoleti. Esegui `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Esegui una volta `sudo zypper refresh rediacc` |

## Manca un modulo del kernel

Su RHEL 10, Rocky Linux 10 e AlmaLinux 10, `rdc machine setup` si ferma con un messaggio che contiene `failed to load` e `module`. Manca un modulo del kernel di cui Rediacc ha bisogno per il suo storage.

Il kernel standard di RHEL 10 è distribuito senza questo modulo, il che è una scelta della distribuzione e non un difetto di Rediacc. Usa invece Oracle Linux 10: il suo Unbreakable Enterprise Kernel predefinito lo include. Vedi [Requisiti](/it/docs/requirements).

## Correlati

- [Risoluzione dei problemi](/it/docs/troubleshooting)
- [Requisiti](/it/docs/requirements)
