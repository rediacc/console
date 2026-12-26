---
title: "Riferimento del server"
description: "Dove si trovano i file dei repository, quali servizi in background mantengono in funzione i repository e le attività quotidiane su un server Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: it
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Riferimento del server

Questa pagina tratta cosa offre un server Rediacc quando un'attività richiede più dei comandi `rdc` di tutti i giorni: dove si trovano i file dei repository, cosa mantiene in funzione i repository e come svolgere le attività comuni. La maggior parte del lavoro si fa da una workstation con `rdc`. Per la progettazione complessiva, vedi [Architettura](/it/docs/architecture), e per le due parti di Rediacc, [La CLI e l'agente server](/it/docs/cli-and-server-agent).

## Struttura delle directory

Il datastore contiene tutti i repository della macchina, in `/mnt/rediacc` per impostazione predefinita. I file di un repository sono leggibili solo mentre è montato, e una shell aperta con `rdc term connect my-app` parte al suo interno. Ogni servizio ha la propria directory:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Anche le immagini Docker, i volumi e i dati dei container sono archiviati nel repository, quindi sono cifrati insieme a esso e lo seguono nei backup e nei fork.

## Servizi systemd

L'agente Rediacc gira come servizi in background sulla macchina e nel funzionamento normale non richiede attenzione. Questi servizi:

- Eseguono un daemon Docker isolato per ogni repository montato.
- Mantengono le route del reverse proxy allineate ai container in esecuzione.
- Montano al boot i repository con avvio automatico e, ogni pochi minuti, riavviano quelli che si sono fermati.

`rdc machine status server-1` li mostra, e `rdc machine health server-1` segnala un servizio che non è in esecuzione. Dopo un aggiornamento, `rdc machine restart-services server-1` li porta sulla nuova versione. Vedi [Avvio automatico](/it/docs/services-autostart).

## Attività comuni

### Eseguire un comando in un container

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Ricreare i servizi dopo una modifica di configurazione

Esegui di nuovo `rdc repo up` dalla workstation:

```bash
rdc repo up my-app
```

Ogni container modificato viene ricreato. Dentro una shell del repository, `renet compose -- up -d`, eseguito dalla directory che contiene `docker-compose.yml`, fa lo stesso per un singolo servizio.

### Trovare quale daemon esegue un container

```bash
rdc machine status server-1
```

Il report elenca ogni repository con i suoi container. `rdc repo status my-app` lo restringe a un solo repository.

### Creare e avviare un repository

1. Crealo. I repository sono cifrati per impostazione predefinita:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Aggiungi `docker-compose.yml` e un `Rediaccfile` al repository.
3. Avvialo:

   ```bash
   rdc repo up my-app
   ```

## Suggerimenti

- Esegui compose dalla directory che contiene `docker-compose.yml`.
- Non modificare mai lo slot di indirizzo di un servizio in `.rediacc.json` dopo il deploy.
- Esegui ogni tanto `rdc machine prune server-1 --dry-run` per trovare risorse residue.
- Crea uno snapshot di backup prima di modifiche rischiose (`rdc backup snapshot`).
- Perdere la password di un repository significa perderne i dati.

## Correlati

- [Riferimento del server: comandi](/it/docs/server-reference-commands)
- [Riferimento del server: storage](/it/docs/server-reference-storage)
- [Networking](/it/docs/networking)
- [Hub](/it/docs/hub)
