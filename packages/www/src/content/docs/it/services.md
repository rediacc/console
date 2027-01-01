---
title: Servizi
description: "Distribuisci e gestisci servizi containerizzati con un Rediaccfile: avvio, arresto, operazioni in blocco e le regole compose che ogni servizio segue."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: it
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Servizi

Un servizio è un container che un repository esegue. Un **Rediaccfile**, uno script Bash dentro il repository, definisce come si avviano e si fermano, e `renet compose`, il comando dell'agente Rediacc sulla macchina, li esegue sul daemon Docker proprio del repository.

## Il Rediaccfile

Un Rediaccfile si chiama `Rediaccfile` o `rediaccfile` e sta nella radice del repository o in una sottodirectory di primo livello. Le directory nascoste vengono saltate. Il file viene incluso con `source`, quindi le sue funzioni condividono un'unica shell e vedono l'ambiente esportato.

| Funzione | Viene eseguita quando | In caso di errore |
|---|---|---|
| `up()` | Il repository si avvia | Un errore nella radice ferma tutto. Un errore in una sottodirectory viene registrato e il resto prosegue |
| `down()` | Il repository si ferma | Al meglio: si tenta ogni Rediaccfile |
| `health()` | Viene eseguito un controllo di salute | Uscita `0` ok, `1` avviso, `2` errore, `75` ancora in avvio |
| `repair()` | `rdc repo repair` | Corregge ciò che la propria `health()` ha riportato |

Ogni funzione è facoltativa. Un file minimo:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Usa `renet compose --` invece di `docker compose`: applica la rete host, assegna gli IP e aggiunge le etichette di cui il proxy ha bisogno, mentre un semplice `docker compose` viene rifiutato. Non usare `sudo docker`: `sudo` elimina `DOCKER_HOST`, e Rediacc lo blocca.

### Ordine e struttura

`up` esegue prima la radice, poi le sottodirectory da A a Z. `down` esegue le sottodirectory da Z ad A, poi la radice. Ogni gruppo di servizi indipendenti ha una sottodirectory con il proprio Rediaccfile e il proprio file compose.

### Ambiente

| Variabile | Descrizione |
|---|---|
| `REDIACC_WORKING_DIR` | Percorso di mount del repository |
| `REDIACC_REPOSITORY` | GUID del repository |
| `REDIACC_NETWORK_ID` | Identificativo dell'ambiente isolato del repository |
| `DOCKER_HOST` | Il daemon Docker proprio del repository |
| `{SERVICE}_IP` | Indirizzo di ciascun servizio, come `POSTGRES_IP` |

Salute, riparazione, timeout e comportamento allo spegnimento sono in [Ciclo di vita del Rediaccfile](/it/docs/services-lifecycle).

## Avviare e fermare

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` monta il repository se serve, avvia il suo daemon Docker, genera la mappa dei servizi dai file compose ed esegue `up()` in ogni Rediaccfile. L'output elenca poi le route del proxy per ogni servizio, e i domini personalizzati compaiono come URL principale.

| Flag | Si applica a | Descrizione |
|---|---|---|
| `--no-start` | `up` | Monta e prepara senza eseguire `up()` |
| `--no-wait` | `up` | Termina quando i container sono partiti. Ogni controllo di salute finisce in background |
| `--unmount` | `down` | Ferma anche il daemon Docker e smonta il repository |
| `--skip-router-restart` | entrambi | Non aggiorna le route del proxy |

Dopo `up()`, ogni servizio HTTP viene sondato finché non accetta connessioni, così la prima richiesta non incontra un 502 del proxy. La sonda si arrende dopo 15 secondi, e `--no-wait` la salta.

## Operazioni in blocco

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` arresta anche i fork. `up --all` avvia i fork solo con `--include-forks`, e nomina ognuno di quelli che lascia fuori insieme al comando che lo avvia.

| Flag | Descrizione |
|---|---|
| `--include-forks` | Solo per `up`: avvia anche i fork |
| `--dry-run` | Mostra cosa succederebbe |
| `--parallel` | Solo per `up`: esegue le operazioni in parallelo |
| `--concurrency <n>` | Solo per `up`: numero massimo di operazioni simultanee (predefinito 3) |

## Segreti in compose

Tieni le credenziali reali fuori dai file compose e dai file `.env` nel repository, perché i fork le ereditano. Un [segreto del repository](/it/docs/repositories-secrets) viene iniettato al momento del deploy e non viene copiato nei fork.

## Correlati

- [Ciclo di vita del Rediaccfile](/it/docs/services-lifecycle): salute, riparazione, timeout
- [Privilegi e capability](/it/docs/services-privileges)
- [Rete dei servizi](/it/docs/services-networking)
- [Avvio automatico al boot](/it/docs/services-autostart)
- [Networking](/it/docs/networking) e [La CLI e l'agente server](/it/docs/cli-and-server-agent)
