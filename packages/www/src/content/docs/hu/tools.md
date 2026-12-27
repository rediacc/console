---
title: "Eszközök"
description: "Fájlok szinkronizálása, terminálok megnyitása, portok alagutazása és a VS Code csatlakoztatása gépekhez és adattárakhoz SSH-n keresztül."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: hu
sourceHash: "968cd9b127ce6f47"
---

# Eszközök

A gépeken és adattárakon végzett mindennapi munkához ezek a parancsok valók: a `repo sync` fájlokat mozgat, a `term` shellt nyit, a `repo logs` és a `repo exec` a konténereket éri el, a `vscode` pedig szerkesztőt nyit. Mindegyik SSH-n keresztül fut. A CLI önfrissítéséről lásd: [Telepítés](/hu/docs/installation).

## Fájlok szinkronizálása

A `repo sync` rsyncet használ SSH-n keresztül. A távoli útvonalak az adattár csatolási pontjához képest relatívak.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

A `--local` feltöltéskor több útvonalat is elfogad. A `--remote` és a `--remote-file` kizárja egymást, és a `--remote-file` pontosan egy helyi fájlt fogad el.

| Kapcsoló | Leírás |
|--------|-------------|
| `--dry-run` | A változások előnézete átvitel nélkül |
| `--mirror` | A célon lévő fölösleges fájlok törlése; csak könyvtárforrásnál |
| `--verify` | Ellenőrzőösszegek ellenőrzése az átvitel után |
| `--exclude <patterns...>` | Az illeszkedő útvonalak kihagyása |

## Terminál megnyitása

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

A gépnév a kiszolgálón nyit shellt. Az adattárnév az adattár elszigetelt környezetében (sandbox) nyit shellt, ahol a `DOCKER_HOST` az adattár saját démonjára mutat, így a `docker ps` csak az ő konténereit listázza. A `-c` egyetlen parancsot futtat, majd kilép.

## Konténerek elérése

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Mindkét parancs a `-c` kapcsolóval nevezi meg a konténert. A `repo logs` a `--lines <n>` és a `--timestamps` kapcsolót is elfogadja. A `repo exec` az `-i` kapcsolóval nyitva tartja az stdin-t, amire a shellnek szüksége van, és az `-u <user>` kapcsolót is elfogadja.

A gép összes konténerének állapotát az `rdc machine status server-1 --containers` mutatja.

## Port továbbítása

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Az alagút helyi portot nyit, amely eléri a konténert. A `--port` nélkül a parancs magától felismeri a portot, ha egyetlen konténer fut.

## A VS Code használata

Telepítse a [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) bővítményt, majd:

```bash
rdc vscode connect my-app
```

A parancs megkeresi a VS Code-ot, megírja az SSH-konfigurációt, és Remote SSH-ablakot nyit az adattár útvonalán. Kapcsolódó parancsok:

Az `rdc vscode list` mutatja a létrehozott kapcsolatokat, az `rdc vscode cleanup --all` mindet eltávolítja, a `-c <name>` pedig egyet távolít el, az `rdc vscode check` pedig ellenőrzi a VS Code-ot és a bővítményt.

### VS Code a böngészőben

Helyi VS Code nélkül szolgálja ki a szerkesztőt az adattár elszigetelt környezetéből, és nyissa meg bármely böngészőben:

```bash
rdc vscode connect my-app --browser
```

A szerkesztőkiszolgáló egyszer települ a gépre, és az elszigetelt környezetben fut, így a fájlfa és a terminál pontosan azt látja, amit az adattár. A böngészőt egy SSH-alagút és egy munkamenetenkénti URL nyitja meg. A kiszolgáló az alagút bezárása után is tovább fut, így az újracsatlakozás újra felhasználja. Az `rdc vscode serve status my-app` és az `rdc vscode serve stop my-app` paranccsal kezelhető.

| Kapcsoló | Leírás |
|--------|-------------|
| `--no-open` | A böngésző megnyitása helyett kiírja az URL-t |
| `--url-only` | Szkripteknek egyetlen URL-sort ír ki, és nyitva tartja az alagutat |
| `--server-provider <id>` | `openvscode` (alapértelmezés) vagy `code-server` |
| `--server-archive <file>` | Telepítés a gépen már meglévő tarballból, internet nélkül |

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent)
- [Puskalap](/hu/docs/rdc-cheat-sheet)
- [Hibaelhárítás](/hu/docs/troubleshooting)
