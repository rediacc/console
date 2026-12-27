---
title: "Tools"
description: "Synchroniseer bestanden, open terminals, tunnel poorten en verbind VS Code via SSH met machines en repository's."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: nl
sourceHash: "968cd9b127ce6f47"
---

# Tools

Deze opdrachten dekken het dagelijkse werk op machines en repository's: `repo sync` verplaatst bestanden, `term` opent shells, `repo logs` en `repo exec` bereiken containers, en `vscode` opent een editor. Ze werken allemaal via SSH. Het bijwerken van de CLI zelf staat bij [Installatie](/nl/docs/installation).

## Bestanden synchroniseren

`repo sync` gebruikt rsync via SSH. Externe paden zijn relatief ten opzichte van het koppelpunt van de repository.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` accepteert bij uploaden meerdere paden. `--remote` en `--remote-file` sluiten elkaar uit, en `--remote-file` verwacht precies één lokaal bestand.

| Optie | Beschrijving |
|--------|-------------|
| `--dry-run` | Wijzigingen vooraf bekijken zonder over te dragen |
| `--mirror` | Overtollige bestanden op de bestemming verwijderen; alleen als de bron een map is |
| `--verify` | Checksums na de overdracht controleren |
| `--exclude <patterns...>` | Overeenkomende paden overslaan |

## Een terminal openen

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Een machinenaam opent een shell op de server. Een repositorynaam opent een shell binnen de sandbox van de repository, met `DOCKER_HOST` ingesteld op de eigen daemon van de repository, zodat `docker ps` alleen haar containers toont. `-c` voert één opdracht uit en sluit af.

## Containers bereiken

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Beide opdrachten noemen de container met `-c`. `repo logs` accepteert ook `--lines <n>` en `--timestamps`. `repo exec` accepteert `-i` om stdin open te houden, wat een shell nodig heeft, en `-u <user>`.

De toestand van de containers op een hele machine krijgt u met `rdc machine status server-1 --containers`.

## Een poort doorsturen

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

De tunnel opent een lokale poort die de container bereikt. Zonder `--port` zoekt de opdracht zelf de poort van één draaiende container.

## VS Code gebruiken

Installeer de extensie [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), en voer daarna uit:

```bash
rdc vscode connect my-app
```

De opdracht zoekt VS Code, schrijft de SSH-configuratie en opent een Remote SSH-venster op het pad van de repository. Verwante opdrachten:

`rdc vscode list` toont de verbindingen die de opdracht heeft aangemaakt, `rdc vscode cleanup --all` verwijdert ze allemaal, `-c <name>` verwijdert er één en `rdc vscode check` controleert VS Code en de extensie.

### VS Code in de browser

Heeft u geen lokale VS Code, dan biedt u de editor vanuit de sandbox van de repository aan en opent u die in elke browser:

```bash
rdc vscode connect my-app --browser
```

De editorserver wordt eenmalig op de machine geïnstalleerd en draait in de sandbox, zodat de bestandsboom en de terminal precies zien wat de repository ziet. Een SSH-tunnel en een URL per sessie openen de browser. De server blijft draaien nadat de tunnel is gesloten, zodat een nieuwe verbinding hem hergebruikt. Beheer hem met `rdc vscode serve status my-app` en `rdc vscode serve stop my-app`.

| Optie | Beschrijving |
|--------|-------------|
| `--no-open` | Toon de URL in plaats van de browser te openen |
| `--url-only` | Toon één regel met de URL voor scripts en houd de tunnel open |
| `--server-provider <id>` | `openvscode` (standaard) of `code-server` |
| `--server-archive <file>` | Installeer uit een tarball die al op de machine staat, zonder internet |

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [De CLI en de serveragent](/nl/docs/cli-and-server-agent)
- [Spiekbrief](/nl/docs/rdc-cheat-sheet)
- [Problemen oplossen](/nl/docs/troubleshooting)
