---
title: "Regole di sicurezza"
description: "Cifratura, credenziali, sandbox e policy di sicurezza dell'host per i repository Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: it
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Regole di sicurezza

Ogni repository è cifrato a riposo e isolato dagli altri. Alcune conseguenze influenzano il modo di lavorare di applicazioni e operatori, e sono raccolte qui.

## Cifratura e credenziali

- **La cifratura è obbligatoria** per i repository standard, e ogni repository ha una propria chiave.
- **Le credenziali risiedono nella configurazione della CLI**, `~/.config/rediacc/rediacc.json` per la configurazione predefinita. Perdere la configurazione significa perdere l'accesso ai volumi cifrati, quindi va sottoposta a backup.
- **Non inserire mai le credenziali in un commit.** Usa `env_file`, i segreti per repository (vedi [Repository](/it/docs/repositories-secrets)) e segreti generati in `up()`.
- **Isolamento.** Daemon Docker, rete e storage di ogni repository sono separati da quelli di ogni altro repository sulla macchina.

## Sandbox

Gli agenti IA lavorano per impostazione predefinita in modalità solo fork. Ogni repository ha una propria chiave SSH, e ogni connessione è in sandbox: gli altri repository sono illeggibili, le scritture nella home sono per repository e il confine è imposto dal kernel.

`sudo` fallisce dentro una sandbox con `no new privileges flag is set`. È voluto: la sandbox vieta l'elevazione dei privilegi, e il proprietario del repository ha già ogni permesso necessario al suo interno. Esegui il lavoro privilegiato sull'host fuori dalla sandbox, oppure da `up()` in un Rediaccfile distribuito con `rdc repo up`.

## Policy di sicurezza dell'host

`rdc machine setup` non installa alcuna policy SELinux o profilo AppArmor personalizzato. Ogni container gira sotto la policy predefinita dell'host su ogni SO supportato. Gli host che richiedono un confinamento più rigido a livello di container devono configurarlo prima del deploy.

| SO | Policy predefinita |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor con il profilo standard dei container Docker |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, contesto container standard; nessuna policy aggiuntiva |
| Debian 13 | AppArmor disponibile ma non applicato a tutti i domini; il profilo Docker si applica comunque |

L'unica eccezione è un container con l'etichetta `rediacc.checkpoint=true`, che gira senza il confinamento AppArmor (vedi [Regole della migrazione live](/it/docs/rules-of-rediacc-criu)). Se la configurazione fallisce con rifiuti SELinux, vedi [Risoluzione dei problemi](/it/docs/troubleshooting).

## Correlati

- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Requisiti](/it/docs/requirements)
- [Modello di sicurezza](/it/docs/security-model)
