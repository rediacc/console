---
title: "Instrumente"
description: "Sincronizați fișiere, deschideți terminale, redirecționați porturi și conectați VS Code la sisteme și depozite prin SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: ro
sourceHash: "968cd9b127ce6f47"
---

# Instrumente

Aceste comenzi acoperă lucrul zilnic cu sistemele și depozitele: `repo sync` mută fișiere, `term` deschide shell-uri, `repo logs` și `repo exec` ajung la containere, iar `vscode` deschide un editor. Toate funcționează prin SSH. Actualizarea CLI-ului este descrisă în [Instalare](/ro/docs/installation).

## Sincronizarea fișierelor

`repo sync` folosește rsync prin SSH. Căile de pe server sunt relative la punctul de montare al depozitului.

```bash
# Conținutul directorului se îmbină cu directorul de pe server
rdc repo sync upload my-app --local ./src --remote /app/src

# Un singur fișier, cu destinație explicită
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Descarcă un director sau un fișier într-un director local existent
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

La încărcare, `--local` acceptă mai multe căi. `--remote` și `--remote-file` se exclud reciproc, iar `--remote-file` primește exact un fișier local.

| Opțiune | Descriere |
|--------|-------------|
| `--dry-run` | Previzualizează modificările fără transfer |
| `--mirror` | Șterge fișierele în plus de la destinație; numai pentru surse de tip director |
| `--verify` | Verifică sumele de control după transfer |
| `--exclude <patterns...>` | Omite căile care se potrivesc |

## Deschiderea unui terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Cu numele unui sistem se deschide un shell pe server. Cu numele unui depozit se deschide un shell în sandboxul depozitului, cu `DOCKER_HOST` setat la daemonul propriu al depozitului, deci `docker ps` listează numai containerele lui. `-c` execută o singură comandă și iese.

## Accesul la containere

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Ambele comenzi indică containerul cu `-c`. `repo logs` acceptă și `--lines <n>` și `--timestamps`. `repo exec` acceptă `-i`, care ține deschisă intrarea stdin, necesară pentru un shell, și `-u <user>`.

Starea containerelor de pe un sistem întreg se vede cu `rdc machine status server-1 --containers`.

## Redirecționarea unui port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunelul deschide un port local care ajunge la container. Fără `--port`, comanda detectează portul unui singur container pornit.

## Folosirea VS Code

Instalați extensia [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), apoi:

```bash
rdc vscode connect my-app
```

Comanda găsește VS Code, scrie configurația SSH și deschide o fereastră Remote SSH la calea depozitului. Comenzi înrudite:

`rdc vscode list` afișează conexiunile create, `rdc vscode cleanup --all` le elimină pe toate și `-c <name>` elimină una, iar `rdc vscode check` verifică VS Code și extensia.

### VS Code în browser

Dacă nu aveți VS Code local, porniți editorul din sandboxul depozitului și deschideți-l în orice browser:

```bash
rdc vscode connect my-app --browser
```

Serverul editorului se instalează o singură dată pe sistem și rulează în sandbox, deci arborele de fișiere și terminalul văd exact ce vede depozitul. Un tunel SSH și un URL separat pentru fiecare sesiune deschid browserul. Serverul rulează în continuare după închiderea tunelului, așa că o reconectare îl refolosește. Administrați-l cu `rdc vscode serve status my-app` și `rdc vscode serve stop my-app`.

| Opțiune | Descriere |
|--------|-------------|
| `--no-open` | Afișează URL-ul în loc să deschidă browserul |
| `--url-only` | Afișează o singură linie cu URL-ul, pentru scripturi, și menține tunelul |
| `--server-provider <id>` | `openvscode` (implicit) sau `code-server` |
| `--server-archive <file>` | Instalează dintr-o arhivă tar aflată deja pe sistem, fără internet |

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [CLI și agentul de pe server](/ro/docs/cli-and-server-agent)
- [Fișă rapidă](/ro/docs/rdc-cheat-sheet)
- [Depanare](/ro/docs/troubleshooting)
