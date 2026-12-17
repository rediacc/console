---
title: "Strumenti"
description: "Sincronizza file, apri terminali, inoltra porte e collega VS Code a macchine e repository via SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: it
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Strumenti

Quattro comandi coprono il lavoro quotidiano su macchine e repository: `repo sync` sposta i file, `term` apre shell, `repo logs` e `repo exec` raggiungono i container, e `vscode` apre un editor. Tutti girano via SSH e non richiedono alcun agente sul server. Gli aggiornamenti automatici della CLI sono in [Installazione](/it/docs/installation).

## Sincronizzare i file

`repo sync` usa rsync via SSH. Un percorso remoto è relativo al mount del repository.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` accetta più percorsi nel caricamento. `--remote` e `--remote-file` si escludono a vicenda, e `--remote-file` accetta esattamente un file locale.

| Opzione | Descrizione |
|--------|-------------|
| `--dry-run` | Mostra l'anteprima delle modifiche senza trasferire |
| `--mirror` | Elimina i file in più nella destinazione; solo per sorgenti directory |
| `--verify` | Verifica i checksum dopo il trasferimento |
| `--exclude <patterns...>` | Salta i percorsi corrispondenti |

## Aprire un terminale

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Il nome di una macchina apre una shell sul server. Il nome di un repository apre una shell dentro la sandbox del repository, con `DOCKER_HOST` impostato sul daemon proprio del repository, quindi `docker ps` elenca solo i suoi container. `-c` esegue un comando ed esce.

## Raggiungere i container

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Entrambi i comandi indicano il container con `-c`. `repo logs` accetta anche `--lines <n>` e `--timestamps`. `repo exec` accetta `-i` per tenere aperto stdin, cosa che una shell richiede, e `-u <user>`.

Lo stato dei container su una macchina si ottiene con `rdc machine status server-1 --containers`.

## Inoltrare una porta

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Il tunnel apre una porta locale che raggiunge il container. Senza `--port`, il comando rileva la porta di un singolo container in esecuzione.

## Usare VS Code

Installa l'estensione [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), poi:

```bash
rdc vscode connect my-app
```

Il comando trova VS Code, scrive la configurazione SSH e apre una finestra Remote SSH sul percorso del repository. Comandi correlati:

`rdc vscode list` mostra le connessioni che ha creato, `rdc vscode cleanup` le rimuove (`--all` per ogni connessione) e `rdc vscode check` verifica VS Code e l'estensione.

### VS Code nel browser

Senza un VS Code locale, serve l'editor dall'interno della sandbox del repository e aprilo in qualsiasi browser:

```bash
rdc vscode connect my-app --browser
```

Il server dell'editor viene installato sulla macchina una sola volta e gira dentro la sandbox, quindi l'albero dei file e il terminale vedono esattamente ciò che vede il repository. Un tunnel SSH e un URL per sessione aprono il browser. Il server continua a funzionare dopo la chiusura del tunnel, quindi una riconnessione lo riusa. Gestiscilo con `rdc vscode serve status my-app` e `rdc vscode serve stop my-app`.

| Opzione | Descrizione |
|--------|-------------|
| `--no-open` | Stampa l'URL invece di aprire il browser |
| `--url-only` | Stampa una riga con l'URL per gli script e mantiene il tunnel |
| `--server-provider <id>` | `openvscode` (predefinito) o `code-server` |
| `--server-archive <file>` | Installa da un tarball già presente sulla macchina, senza internet |

## Correlati

- [Repository](/it/docs/repositories)
- [La CLI e l'agente server](/it/docs/rdc-vs-renet)
- [Cheat sheet](/it/docs/rdc-cheat-sheet)
- [Risoluzione dei problemi](/it/docs/troubleshooting)
