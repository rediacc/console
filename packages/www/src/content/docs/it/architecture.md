---
title: Architettura
description: Cosa offre Rediacc a ogni repository - la CLI e l'agente server, un daemon Docker isolato e la cifratura per repository, e dove risiede la configurazione
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: it
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Architettura

Rediacc ha due parti che dialogano via SSH: la CLI `rdc` sulla workstation dell'operatore e l'agente Rediacc su ogni server. Questa pagina spiega come si dividono il lavoro, quale isolamento riceve ogni repository e dove risiede la configurazione.

## Stack completo

Il traffico passa da internet a un reverse proxy e poi ai repository di un server. Ogni repository è un'unità isolata a sé:

- **Un proprio daemon Docker.** Container, immagini, reti e volumi appartengono a un solo repository.
- **Un proprio intervallo di rete privato.** Ogni servizio riceve un indirizzo proprio, e i container di repository diversi non possono raggiungersi tra loro.
- **Una propria chiave di cifratura.** Il repository è cifrato a riposo, e la chiave è conservata nella configurazione del cliente.

Il reverse proxy (Traefik) individua i container in esecuzione in tutti i repository e instrada verso di loro il traffico pubblico, senza alcuna configurazione manuale del proxy. Vedi [Networking](/it/docs/networking).

## Due strumenti

- **rdc** gira su macOS, Linux o Windows. Legge la configurazione locale, si connette ai server via SSH e guida l'agente Rediacc.
- **L'agente Rediacc** gira sul server con privilegi di root. Gestisce i repository cifrati, i loro daemon Docker, l'orchestrazione dei servizi e il reverse proxy. `rdc` lo installa e lo mantiene aggiornato.

Ogni comando `rdc` svolge il proprio lavoro via SSH, quindi non serve collegarsi a mano via SSH. Per una regola pratica sulle due parti, vedi [La CLI e l'agente server](/it/docs/cli-and-server-agent). Per un cluster di prova in locale, vedi [VM sperimentali](/it/docs/experimental-vms).

## L'utente rediacc

`rdc machine setup` crea un utente di sistema `rediacc` che possiede i file dei repository ed esegue le funzioni del Rediaccfile. Nessuno accede con questo utente. `rdc` si connette con l'utente SSH configurato (per esempio `deploy`), e il lavoro sui repository viene eseguito come `rediacc`.

1. L'utente SSH deve avere privilegi `sudo`.
2. Tutti i dati dei repository appartengono a `rediacc`, qualunque sia l'utente SSH che li gestisce.
3. `up()` e `down()` in un Rediaccfile vengono eseguiti come `rediacc`.

## Isolamento Docker

Quando un repository si avvia, riceve un daemon Docker dedicato:

- Container di repository diversi non possono vedersi.
- Ogni repository ha la propria cache di immagini, le proprie reti e i propri volumi.
- L'eventuale daemon Docker dell'host resta separato.

Le funzioni del Rediaccfile e le shell del repository raggiungono automaticamente il daemon giusto, con `DOCKER_HOST` già impostato. I dati del daemon risiedono all'interno del repository cifrato, quindi sono isolati dall'host e dagli altri repository.

Un agente IA che entra in un repository con `rdc term connect <repo>` ottiene lo stesso isolamento: una sessione `rediacc` senza privilegi, confinata a quel repository e al suo unico daemon. Il flusso fork-first dà a ogni attività un proprio fork, così l'agente non tocca mai un repository grand (di produzione). Vedi [Sicurezza degli agenti IA e guardrail](/it/docs/ai-agents-safety).

## Struttura della configurazione

Tutto lo stato della CLI è un unico file JSON sotto `~/.config/rediacc/`, come `rediacc.json`. La configurazione predefinita viene creata al primo utilizzo, e `rdc config init <name>` ne crea una con nome. La connessione SSH diretta non richiede alcun servizio esterno. La [sincronizzazione cifrata della configurazione](/it/docs/config-storage) facoltativa memorizza lo stesso file per ogni team. Le sue sezioni e la modifica sicura sono descritte in [Struttura della configurazione](/it/docs/architecture-config).

## Approfondimenti

- [Storage e cifratura](/it/docs/architecture-storage), repository cifrati, backend di storage e repository Kubernetes
- [Struttura della configurazione](/it/docs/architecture-config), il file di configurazione e come modificarlo

## Correlati

- [La CLI e l'agente server](/it/docs/cli-and-server-agent)
- [Riferimento del server](/it/docs/server-reference)
- [Modello di sicurezza](/it/docs/security-model)
