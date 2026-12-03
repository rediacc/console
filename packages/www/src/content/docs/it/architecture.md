---
title: Architettura
description: Come funziona Rediacc - la divisione tra rdc e renet, i daemon Docker isolati per repository e dove risiede lo stato
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: it
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Architettura

Rediacc è composto da due strumenti che dialogano via SSH: `rdc` sulla workstation dell'operatore e `renet` su ogni server. Questa pagina spiega come si dividono il lavoro, come vengono isolati i repository e dove risiede la configurazione.

## Stack completo

Il traffico passa da internet a un reverse proxy e poi ai daemon Docker isolati, ciascuno supportato da storage cifrato.

![Architettura dello stack completo](/img/arch-full-stack.svg)

Ogni repository ha il proprio daemon Docker, la propria sottorete di IP loopback (una /26, 64 indirizzi) e il proprio volume BTRFS cifrato con LUKS. Un route server individua i container in esecuzione su tutti i daemon e passa le regole di instradamento a Traefik.

## Due strumenti

![Architettura a due strumenti](/img/arch-two-tool.svg)

- **rdc** gira su macOS, Linux o Windows. Legge la configurazione locale, si connette ai server via SSH e invoca renet.
- **renet** gira sul server con privilegi di root. Gestisce le immagini disco cifrate, i daemon Docker, l'orchestrazione dei servizi e il reverse proxy.

Ogni comando `rdc` diventa una chiamata SSH che esegue renet sul server, quindi non serve collegarsi a mano via SSH. Per una regola pratica su quale strumento usare, vedi [rdc vs renet](/it/docs/rdc-vs-renet). Per un cluster di prova in locale, vedi [VM sperimentali](/it/docs/experimental-vms).

## L'utente rediacc

`rdc machine setup` crea un utente di sistema `rediacc` (UID 7111, shell `/sbin/nologin`) che possiede i file dei repository ed esegue le funzioni del Rediaccfile. Nessuno accede con questo utente. `rdc` si connette con l'utente SSH configurato (per esempio `deploy`), e renet esegue il lavoro sui repository come `rediacc` tramite `sudo`.

1. L'utente SSH deve avere privilegi `sudo`.
2. Tutti i dati dei repository appartengono a `rediacc`, qualunque sia l'utente SSH che li gestisce.
3. `up()` e `down()` in un Rediaccfile vengono eseguiti come `rediacc`.

## Isolamento Docker

Quando un repository viene montato, renet avvia per lui un daemon Docker dedicato, con un proprio socket il cui nome deriva dall'ID di rete del repository:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Container di repository diversi non possono vedersi.
- Ogni repository ha la propria cache di immagini, le proprie reti e i propri volumi.
- L'eventuale daemon Docker dell'host resta separato.

Alle funzioni del Rediaccfile viene impostato automaticamente `DOCKER_HOST` sul socket giusto. Anche i dati del daemon risiedono all'interno del mount cifrato del repository, quindi sono isolati dall'host e dagli altri repository.

Un agente AI che entra in un repository con `rdc term connect <repo>` ottiene lo stesso isolamento: una sessione `rediacc` senza privilegi, in un proprio mount namespace, limitata a quel solo daemon. Il flusso fork-first aggiunge un fork copy-on-write per ogni attività, così l'agente non tocca mai un repository grand (di produzione). Vedi [Sicurezza degli AI Agent e guardrail](/it/docs/ai-agents-safety).

## Struttura della configurazione

Tutto lo stato della CLI è un unico file JSON sotto `~/.config/rediacc/`, come `rediacc.json`. La configurazione predefinita viene creata al primo utilizzo, e `rdc config init <name>` ne crea una con nome. La connessione SSH diretta non richiede alcun servizio esterno. La [sincronizzazione cifrata della configurazione](/it/docs/config-storage) facoltativa memorizza lo stesso file per ogni team. Campi, bucket e modifica sicura sono descritti in [Struttura della configurazione](/it/docs/architecture-config).

## Approfondimenti

- [Storage e cifratura](/it/docs/architecture-storage), repository LUKS, backend di storage e repository Kubernetes
- [Struttura della configurazione](/it/docs/architecture-config), il file di configurazione e come modificarlo

## Correlati

- [rdc vs renet](/it/docs/rdc-vs-renet)
- [Riferimento del server](/it/docs/server-reference)
- [Modello di sicurezza](/it/docs/security-model)
