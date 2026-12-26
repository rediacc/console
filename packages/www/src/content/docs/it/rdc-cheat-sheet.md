---
title: Cheat sheet della CLI RDC
description: "Riferimento rapido ai comandi rdc usati in ogni distribuzione. Aggiungi --help a qualsiasi comando per l'insieme completo di opzioni."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: it
sourceHash: "8ad1b19a5069fd5c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

# Cheat sheet della CLI RDC

Ecco i comandi che compaiono in ogni distribuzione, raggruppati per attività. Un repository si indica con un ref: `name`, `name:tag` per un fork, facoltativamente `name@machine`. Per backup e migrazione vedi la [cheat sheet dei backup](/it/docs/rdc-cheat-sheet-backup). Esegui qualsiasi comando con `--help` per ogni opzione.

## Ciclo di vita del repository

| Comando | Descrizione |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Crea un repository |
| `rdc repo up <repo>` | Monta e distribuisce un repository |
| `rdc repo down <repo>` | Ferma un repository; `--unmount` lo blocca anche |
| `rdc repo list [-m <machine>]` | Elenca i repository |
| `rdc repo fork <repo> --tag <tag>` | Fork quasi istantaneo che condivide i dati non modificati; `--up` lo avvia |
| `rdc repo promote <repo>:<tag>` | Promuove in produzione un fork convalidato |
| `rdc repo resize <repo> --size <size>` | Ridimensiona un repository fermo; `repo expand` ingrandisce uno in esecuzione |
| `rdc repo delete <repo>` | Elimina un repository |

## Segreti per repository

Credenziali di deploy in sola scrittura. `get` restituisce un digest, mai il valore. Un fork non eredita alcun segreto, quindi impostali esplicitamente sul fork. Vedi [Repository](/it/docs/repositories-secrets).

| Comando | Descrizione |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Crea un segreto, con il valore letto da stdin; `--mode env\|file` sceglie la consegna |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Rimuove un segreto, con il suo valore letto da stdin come prova; poi va impostato quello nuovo. `--rotate-secret` salta il controllo ed è registrato nell'audit |
| `rdc repo secret list <repo>` | Nomi e modalità di consegna |
| `rdc repo secret get <repo> --key <KEY>` | Digest e modalità |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | Elimina un segreto |

## Macchine

| Comando | Descrizione |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Registra una macchina |
| `rdc machine setup <machine>` | Esegue il provisioning di una macchina |
| `rdc machine status <machine>` | Stato completo; aggiungi `--system`, `--containers`, `--repositories`, `--services`, `--network` o `--block-devices` per restringere |
| `rdc machine prune <machine>` | Rimuove le risorse orfane; `--dry-run` mostra l'anteprima |
| `rdc machine deprovision <machine>` | Distrugge una macchina creata tramite provisioning cloud |

## Terminale, container e sincronizzazione

| Comando | Descrizione |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Shell su una macchina, oppure dentro un repository |
| `rdc term connect <repo> -c "<command>"` | Esegue un comando ed esce |
| `rdc repo sync upload <repo> --local <paths...>` | Carica file o directory |
| `rdc repo sync download <repo> --local <dir>` | Scarica una directory |
| `rdc repo logs <repo> -c <container> --follow` | Trasmette in streaming i log di un container |
| `rdc repo exec <repo> -c <container> -- <command>` | Esegue un comando in un container; `-i` per una shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Inoltra la porta di un container |
| `rdc vscode connect <repo>` | Sessione SSH remota; `--browser` serve l'editor in un browser |

## Configurazione

| Comando | Descrizione |
|---------|-------------|
| `rdc config init <name>` | Crea una configurazione con nome |
| `rdc config list` | Elenca le configurazioni; `show` e `current` le ispezionano |
| `rdc --config <name> <command>` | Esegue con una configurazione con nome |
| `rdc doctor` | Controlla la toolchain e la configurazione |

## Feedback

| Comando | Descrizione |
|---------|-------------|
| `rdc feedback report --last` | Mostra l'anteprima di un report dal comando fallito più recente; `--yes` lo invia |
| `rdc feedback list` | Segue i report |

## Correlati

- [Cheat sheet dei backup](/it/docs/rdc-cheat-sheet-backup)
- [Riferimento della CLI](/it/docs/cli-application)
- [Strumenti](/it/docs/tools)
- [Risoluzione dei problemi](/it/docs/troubleshooting)
