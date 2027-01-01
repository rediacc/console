---
title: "Verktyg"
description: "Synkronisera filer, öppna terminaler, tunnla portar och anslut VS Code till maskiner och repositoryn över SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: sv
sourceHash: "968cd9b127ce6f47"
---

# Verktyg

De här kommandona täcker det dagliga arbetet med maskiner och repositoryn: `repo sync` flyttar filer, `term` öppnar skal, `repo logs` och `repo exec` når containrar och `vscode` öppnar en editor. Alla körs över SSH. Hur CLI:t uppdaterar sig självt beskrivs i [Installation](/sv/docs/installation).

## Synkronisera filer

`repo sync` använder rsync över SSH. Sökvägar på servern anges relativt repositoryts montering.

```bash
# Katalogens innehåll läggs till i katalogen på servern
rdc repo sync upload my-app --local ./src --remote /app/src

# En enda fil med angivet mål
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Ladda ned en katalog, eller en fil till en befintlig lokal katalog
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` tar flera sökvägar vid uppladdning. `--remote` och `--remote-file` utesluter varandra, och `--remote-file` tar exakt en lokal fil.

| Alternativ | Beskrivning |
|--------|-------------|
| `--dry-run` | Förhandsgranska ändringarna utan att överföra |
| `--mirror` | Ta bort överflödiga filer i målet. Endast när källan är en katalog |
| `--verify` | Verifiera kontrollsummorna efter överföringen |
| `--exclude <patterns...>` | Hoppa över matchande sökvägar |

## Öppna en terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Ett maskinnamn öppnar ett skal på servern. Ett repositorynamn öppnar ett skal inne i repositoryts sandlåda, med `DOCKER_HOST` satt till repositoryts egen daemon, så att `docker ps` bara listar dess containrar. `-c` kör ett kommando och avslutar.

## Nå containrar

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Båda kommandona anger containern med `-c`. `repo logs` tar även `--lines <n>` och `--timestamps`. `repo exec` tar `-i` för att hålla stdin öppen, vilket ett skal behöver, och `-u <user>`.

Containrarnas tillstånd på hela maskinen får du med `rdc machine status server-1 --containers`.

## Vidarebefordra en port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunneln öppnar en lokal port som når containern. Utan `--port` känner kommandot av porten i en enda container som körs.

## Använda VS Code

Installera tillägget [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) och kör sedan:

```bash
rdc vscode connect my-app
```

Kommandot hittar VS Code, skriver SSH-konfigurationen och öppnar ett Remote SSH-fönster på repositoryts sökväg. Närliggande kommandon:

`rdc vscode list` visar anslutningarna det har skapat, `rdc vscode cleanup --all` tar bort alla, `-c <name>` tar bort en och `rdc vscode check` verifierar VS Code och tillägget.

### VS Code i webbläsaren

Har du inget lokalt VS Code kan du köra editorn inifrån repositoryts sandlåda och öppna den i valfri webbläsare:

```bash
rdc vscode connect my-app --browser
```

Editorservern installeras en gång på maskinen och körs inne i sandlådan, så filträdet och terminalen ser exakt det som repositoryt ser. En SSH-tunnel och en URL per session öppnar webbläsaren. Servern fortsätter att köras när tunneln stängs, så en ny anslutning återanvänder den. Hantera den med `rdc vscode serve status my-app` och `rdc vscode serve stop my-app`.

| Alternativ | Beskrivning |
|--------|-------------|
| `--no-open` | Skriv ut URL:en i stället för att öppna webbläsaren |
| `--url-only` | Skriv ut en rad med URL för skript och håll tunneln öppen |
| `--server-provider <id>` | `openvscode` (standard) eller `code-server` |
| `--server-archive <file>` | Installera från ett tar-arkiv som redan finns på maskinen, utan internet |

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [CLI:t och serveragenten](/sv/docs/cli-and-server-agent)
- [Lathund för RDC CLI](/sv/docs/rdc-cheat-sheet)
- [Felsökning](/sv/docs/troubleshooting)
