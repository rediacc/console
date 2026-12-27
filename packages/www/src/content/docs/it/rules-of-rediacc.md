---
title: "Regole di Rediacc"
description: "Le convenzioni che un'applicazione deve seguire per girare in un repository Rediacc: Rediaccfile, compose, distribuzione ed errori comuni."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: it
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Regole di Rediacc

Ogni repository gira in un ambiente isolato con un proprio daemon Docker, un volume cifrato e un intervallo di indirizzi dedicato. Un'applicazione che segue le regole di questa pagina vi funziona senza modifiche. Rete, storage, migrazione live e sicurezza hanno pagine proprie.

## Rediaccfile

- Ogni repository richiede un `Rediaccfile`, uno script bash con funzioni del ciclo di vita.
- `up()` avvia i servizi e `down()` li ferma. `info()` è facoltativa e riporta lo stato.
- Il file viene incluso con `source`, quindi può usare variabili di shell oltre alle variabili d'ambiente.

| Variabile | Descrizione |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Radice del repository montato |
| `REDIACC_NETWORK_ID` | Identificatore di isolamento di rete |
| `REDIACC_REPOSITORY` | GUID del repository |
| `{SVCNAME}_IP` | Indirizzo di un servizio, con il nome del servizio in maiuscolo |

Esempio minimo:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Usa `renet compose`, mai `docker compose`.** È il comando dell'agente Rediacc sulla macchina e applica isolamento di rete, rete host, indirizzi per servizio ed etichette dei servizi.
- **Non impostare `network_mode`.** La rete host è imposta su ogni servizio.
- **Non impostare le etichette che `renet compose` inietta**, come `rediacc.service_ip`. Le etichette da impostare a mano sono elencate in [Etichette di routing](/it/docs/networking-labels).
- **Le mappature `ports:` vengono ignorate.** Aggiungi `rediacc.service_port` per una route HTTP (un servizio che non la ha non ne ottiene alcuna), e `rediacc.tcp_ports` o `rediacc.udp_ports` per inoltrare altre porte.
- **Non avviare servizi con un semplice `docker run`.** Un container di questo tipo viene rimosso quando la macchina si riavvia o il repository viene fermato, con tutto ciò che ha scritto fuori da un volume. I servizi Compose avviati da `up()` vengono creati di nuovo all'avvio successivo.
- **Le policy di riavvio sono sicure.** Vengono gestite automaticamente, e i container fermi vengono recuperati.
- **Le impostazioni pericolose vengono rifiutate.** `privileged: true`, `pid: host`, `ipc: host` e i bind mount dell'host su percorsi di sistema falliscono, sia in compose sia sull'API Docker.

All'interno di ogni container, `SERVICE_IP` contiene il suo indirizzo e `REDIACC_NETWORK_ID` l'identificativo dell'ambiente del repository.

## Distribuzione

| Comando | Effetto |
|---------|--------|
| `rdc repo up` | Monta il volume quando serve, poi esegue `up()` |
| `rdc repo down` | Esegue `down()`; `--unmount` ferma anche il Docker dell'app e blocca il volume |
| `rdc repo fork` | Crea una copia isolata con GUID e ambiente propri, pronta in pochi secondi a qualsiasi dimensione perché condivide con l'originale i dati non modificati |
| `rdc repo promote <fork>` | Sostituisce i dati dell'originale con quelli del fork, mantenendone l'identità; i vecchi dati restano come fork di backup, e `promote` su di esso ripristina |

Dopo un deploy, `repo up` e `repo fork --up` stampano lo schema degli URL per ogni servizio con l'etichetta `rediacc.service_port`. Le route diventano attive alcuni secondi dopo. Un avviso "Proxy is not running" negli ambienti di sviluppo è solo informativo.

Promuovere un fork testato è il percorso di aggiornamento sicuro: crea il fork, aggiorna il fork, verifica, poi promuovi.

## Errori comuni

| Errore | Invece |
|---------|---------|
| `docker compose` nel Rediaccfile | `renet compose` |
| `privileged: true` | Non serve. Un servizio chiede singole capability con un'[etichetta o `cap_add`](/it/docs/services-privileges#capability-labels) |
| IP grezzi nella configurazione memorizzata | Nomi dei servizi, che si risolvono correttamente in ogni fork |
| `rdc term connect -c` per aggirare un comando che fallisce | Segnala il guasto con `rdc feedback report` |
| Residui dopo un'eliminazione legacy | `rdc machine prune <machine>` |

## Correlati

- [Regole di rete](/it/docs/rules-of-rediacc-networking) per indirizzi, route e storage
- [Regole della migrazione live](/it/docs/rules-of-rediacc-criu) per checkpoint e ripristino
- [Regole di sicurezza](/it/docs/rules-of-rediacc-security) per cifratura, sandbox e policy dell'host
- [Servizi](/it/docs/services)
- [Guida alla migrazione](/it/docs/migration)
