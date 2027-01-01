---
title: "Nástroje"
description: "Synchronizujte súbory, otvárajte terminály, tunelujte porty a pripojte VS Code k strojom a repozitárom cez SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: sk
sourceHash: "968cd9b127ce6f47"
---

# Nástroje

Každodennú prácu so strojmi a repozitármi pokrývajú tieto príkazy: `repo sync` presúva súbory, `term` otvára shelly, `repo logs` a `repo exec` sa dostanú do kontajnerov a `vscode` otvorí editor. Všetky fungujú cez SSH. Aktualizácie samotného CLI opisuje [Inštalácia](/sk/docs/installation).

## Synchronizácia súborov

`repo sync` používa rsync cez SSH. Vzdialené cesty sú relatívne k bodu pripojenia repozitára.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` prijíma pri nahrávaní viac ciest. `--remote` a `--remote-file` sa navzájom vylučujú a `--remote-file` prijíma práve jeden lokálny súbor.

| Voľba | Popis |
|--------|-------------|
| `--dry-run` | Náhľad zmien bez prenosu |
| `--mirror` | Odstráni nadbytočné súbory v cieli; iba pri zdroji, ktorý je priečinok |
| `--verify` | Po prenose overí kontrolné súčty |
| `--exclude <patterns...>` | Preskočí zodpovedajúce cesty |

## Otvorenie terminálu

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Názov stroja otvorí shell na serveri. Názov repozitára otvorí shell v sandboxe repozitára s `DOCKER_HOST` nastaveným na vlastného démona repozitára, takže `docker ps` vypíše iba jeho kontajnery. `-c` spustí jeden príkaz a skončí.

## Prístup ku kontajnerom

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Oba príkazy určujú kontajner prepínačom `-c`. `repo logs` prijíma aj `--lines <n>` a `--timestamps`. `repo exec` prijíma `-i`, ktorý ponechá štandardný vstup (stdin) otvorený, čo shell potrebuje, a `-u <user>`.

Stav kontajnerov na celom stroji zobrazí `rdc machine status server-1 --containers`.

## Presmerovanie portu

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunel otvorí lokálny port, ktorý vedie do kontajnera. Bez `--port` príkaz zistí port jediného bežiaceho kontajnera.

## Použitie VS Code

Nainštalujte rozšírenie [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) a potom:

```bash
rdc vscode connect my-app
```

Príkaz nájde VS Code, zapíše konfiguráciu SSH a otvorí okno Remote SSH na ceste repozitára. Súvisiace príkazy:

`rdc vscode list` zobrazí pripojenia, ktoré vytvoril, `rdc vscode cleanup --all` ich odstráni všetky, `-c <name>` odstráni jedno a `rdc vscode check` overí VS Code a rozšírenie.

### VS Code v prehliadači

Bez lokálneho VS Code spustite editor vnútri sandboxu repozitára a otvorte ho v ľubovoľnom prehliadači:

```bash
rdc vscode connect my-app --browser
```

Server editora sa na stroj nainštaluje raz a beží vnútri sandboxu, takže strom súborov aj terminál vidia presne to, čo vidí repozitár. Prehliadač sa otvorí cez tunel SSH a adresu URL pre danú reláciu. Server beží aj po zatvorení tunela, takže nové pripojenie ho použije znova. Spravujete ho príkazmi `rdc vscode serve status my-app` a `rdc vscode serve stop my-app`.

| Voľba | Popis |
|--------|-------------|
| `--no-open` | Vypíše URL namiesto otvorenia prehliadača |
| `--url-only` | Pre skripty vypíše jeden riadok s URL a drží tunel |
| `--server-provider <id>` | `openvscode` (predvolené) alebo `code-server` |
| `--server-archive <file>` | Inštalácia z archívu tarball, ktorý už je na stroji, bez internetu |

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [CLI a serverový agent](/sk/docs/cli-and-server-agent)
- [Ťahák RDC CLI](/sk/docs/rdc-cheat-sheet)
- [Riešenie problémov](/sk/docs/troubleshooting)
