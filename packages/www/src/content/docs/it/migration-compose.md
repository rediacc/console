---
title: "Migrare i file Compose"
description: "Adatta un docker-compose.yml a un repository Rediacc: rete host, nomi dei servizi e binding automatico."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: it
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Migrare i file Compose

Ogni repository esegue il proprio daemon Docker, e ciascuno dei suoi servizi riceve un proprio indirizzo. Un file compose scritto per Docker ordinario richiede alcune eliminazioni prima di funzionare con `renet compose`, il comando dell'agente Rediacc che avvia i servizi. Non serve aggiungere nulla.
`rdc repo import-check` elenca le modifiche di cui un file compose ha bisogno, controllate in base alle regole che un repository applica. Vedi [Controllare prima l'app](/it/docs/migration#check-the-app-first).

## Prima e dopo

File tradizionale:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

File del repository:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Cosa cambia

1. **Rimuovi le mappature `ports:`.** La rete host le ignora. Per esporre un servizio via HTTP, aggiungi l'etichetta `rediacc.service_port`. L'inoltro TCP e UDP usa `rediacc.tcp_ports` e `rediacc.udp_ports`.
2. **Rimuovi `network_mode`.** `renet compose` imposta la rete host su ogni servizio.
3. **Mantieni le policy di riavvio.** Vengono gestite automaticamente, e un watchdog recupera i container fermi.
4. **Connettiti tramite il nome del servizio.** Ogni nome di servizio si risolve nell'indirizzo giusto all'interno del repository, per esempio `postgres` o `redis`. Gli IP grezzi nelle stringhe di connessione, soprattutto quelli salvati in database o file di configurazione, rompono l'isolamento dei fork. Ogni nome si risolve correttamente in ogni fork.
5. **Lascia stare il binding.** Un servizio può ascoltare su `0.0.0.0` o su `localhost` e finisce comunque sul proprio indirizzo. Non possono verificarsi conflitti di porta tra repository.

L'indirizzo di un servizio è disponibile anche come `{SERVICE}_IP`: il nome del servizio in maiuscolo, con i trattini sostituiti da underscore. Il servizio `listmonk-app` diventa `LISTMONK_APP_IP`. Il binding esplicito a esso è facoltativo.

## Impostazioni bloccate

`privileged: true`, `pid: host`, `ipc: host` e i bind mount dell'host su percorsi di sistema vengono rifiutati. Non impostare le etichette che `renet compose` inietta, come `rediacc.service_ip`. Le etichette da impostare a mano sono elencate in [Etichette di routing](/it/docs/networking-labels).

## Controllare il risultato

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Se un servizio si comporta in modo anomalo, verifica che sia stato avviato con `renet compose` e non con `docker compose`.

## Correlati

- [Guida alla migrazione](/it/docs/migration)
- [Servizi](/it/docs/services-networking) per l'assegnazione degli indirizzi
- [Networking](/it/docs/networking) per route e domini
- [Regole di Rediacc](/it/docs/rules-of-rediacc)
