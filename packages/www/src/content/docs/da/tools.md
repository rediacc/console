---
title: "Værktøjer"
description: "Synkroniser filer, åbn terminaler, tunneler porte, og forbind VS Code til maskiner og repositories over SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: da
sourceHash: "968cd9b127ce6f47"
---

# Værktøjer

Disse kommandoer dækker det daglige arbejde på maskiner og repositories: `repo sync` flytter filer, `term` åbner shells, `repo logs` og `repo exec` giver adgang til containere, og `vscode` åbner en editor. De kører alle over SSH. Opdatering af selve CLI'en er beskrevet i [Installation](/da/docs/installation).

## Synkroniser filer

`repo sync` bruger rsync over SSH. Stier på fjernmaskinen er relative til repositoryets monteringspunkt.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` accepterer flere stier ved upload. `--remote` og `--remote-file` udelukker hinanden, og `--remote-file` tager præcis én lokal fil.

| Mulighed | Beskrivelse |
|--------|-------------|
| `--dry-run` | Se ændringerne på forhånd uden at overføre |
| `--mirror` | Slet overskydende filer på destinationen. Kun når kilden er en mappe |
| `--verify` | Kontrollér kontrolsummer efter overførslen |
| `--exclude <patterns...>` | Spring stier over, der matcher |

## Åbn en terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Et maskinnavn åbner en shell på serveren. Et repository-navn åbner en shell inde i repositoryets sandbox med `DOCKER_HOST` sat til repositoryets egen daemon, så `docker ps` kun viser dets containere. `-c` kører én kommando og afslutter.

## Få adgang til containere

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Begge kommandoer angiver containeren med `-c`. `repo logs` tager også `--lines <n>` og `--timestamps`. `repo exec` tager `-i` for at holde stdin åben, hvilket en shell kræver, og `-u <user>`.

Containernes tilstand på en hel maskine får du med `rdc machine status server-1 --containers`.

## Videresend en port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunnelen åbner en lokal port, der fører til containeren. Uden `--port` finder kommandoen selv porten, når der kun kører én container.

## Brug VS Code

Installer udvidelsen [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), og kør derefter:

```bash
rdc vscode connect my-app
```

Kommandoen finder VS Code, skriver SSH-konfigurationen og åbner et Remote SSH-vindue på repositoryets sti. Beslægtede kommandoer:

`rdc vscode list` viser de forbindelser, den har oprettet, `rdc vscode cleanup --all` fjerner dem alle, og `-c <name>` fjerner én, og `rdc vscode check` kontrollerer VS Code og udvidelsen.

### VS Code i browseren

Uden en lokal VS Code kan du køre editoren inde i repositoryets sandbox og åbne den i en hvilken som helst browser:

```bash
rdc vscode connect my-app --browser
```

Editorserveren installeres én gang på maskinen og kører inde i sandboxen, så filtræet og terminalen ser præcis det, repositoryet ser. En SSH-tunnel og en URL pr. session åbner browseren. Serveren kører videre, når tunnelen lukker, så en ny forbindelse genbruger den. Styr den med `rdc vscode serve status my-app` og `rdc vscode serve stop my-app`.

| Mulighed | Beskrivelse |
|--------|-------------|
| `--no-open` | Udskriv URL'en i stedet for at åbne browseren |
| `--url-only` | Udskriv én linje med URL'en til scripts, og hold tunnelen åben |
| `--server-provider <id>` | `openvscode` (standard) eller `code-server` |
| `--server-archive <file>` | Installer fra en tarball, der allerede ligger på maskinen, uden internet |

## Relateret

- [Repositories](/da/docs/repositories)
- [CLI'en og serveragenten](/da/docs/cli-and-server-agent)
- [Snydeark til rdc-CLI'en](/da/docs/rdc-cheat-sheet)
- [Fejlfinding](/da/docs/troubleshooting)
