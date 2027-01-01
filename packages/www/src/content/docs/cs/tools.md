---
title: "Nástroje"
description: "Synchronizujte soubory, otevírejte terminály, tunelujte porty a připojujte VS Code ke strojům a repozitářům přes SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: cs
sourceHash: "968cd9b127ce6f47"
---

# Nástroje

Každodenní práci se stroji a repozitáři pokrývají tyto příkazy: `repo sync` přesouvá soubory, `term` otevírá shelly, `repo logs` a `repo exec` se dostanou do kontejnerů a `vscode` otevírá editor. Všechny fungují přes SSH. Aktualizace samotného CLI popisuje stránka [Instalace](/cs/docs/installation).

## Synchronizace souborů

`repo sync` používá rsync přes SSH. Vzdálené cesty jsou relativní k přípojnému bodu repozitáře.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

Při nahrávání přijímá `--local` několik cest. `--remote` a `--remote-file` se navzájem vylučují a `--remote-file` přijímá právě jeden místní soubor.

| Volba | Popis |
|--------|-------------|
| `--dry-run` | Náhled změn bez přenosu |
| `--mirror` | Odstraní v cíli nadbytečné soubory; jen když je zdrojem adresář |
| `--verify` | Po přenosu ověří kontrolní součty |
| `--exclude <patterns...>` | Vynechá odpovídající cesty |

## Otevření terminálu

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Název stroje otevře shell na serveru. Název repozitáře otevře shell uvnitř sandboxu repozitáře s proměnnou `DOCKER_HOST` nastavenou na vlastního démona repozitáře, takže `docker ps` vypíše jen jeho kontejnery. `-c` spustí jeden příkaz a skončí.

## Přístup ke kontejnerům

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

U obou příkazů určíte kontejner přepínačem `-c`. `repo logs` přijímá také `--lines <n>` a `--timestamps`. `repo exec` přijímá `-i`, které nechá otevřený stdin, což shell potřebuje, a `-u <user>`.

Stav kontejnerů na celém stroji zjistíte pomocí `rdc machine status server-1 --containers`.

## Přesměrování portu

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunel otevře místní port, který vede do kontejneru. Bez `--port` příkaz zjistí port jediného běžícího kontejneru.

## Použití VS Code

Nainstalujte rozšíření [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) a potom:

```bash
rdc vscode connect my-app
```

Příkaz najde VS Code, zapíše konfiguraci SSH a otevře okno Remote SSH ve složce repozitáře. Související příkazy:

`rdc vscode list` ukáže spojení, která příkaz vytvořil, `rdc vscode cleanup --all` je odstraní všechna, `-c <name>` odstraní jedno a `rdc vscode check` ověří VS Code a rozšíření.

### VS Code v prohlížeči

Bez místního VS Code můžete editor provozovat zevnitř sandboxu repozitáře a otevřít ho v libovolném prohlížeči:

```bash
rdc vscode connect my-app --browser
```

Server editoru se na stroj nainstaluje jednou a běží uvnitř sandboxu, takže strom souborů i terminál vidí přesně to, co vidí repozitář. Prohlížeč otevřete přes tunel SSH a adresu URL platnou pro danou relaci. Server po zavření tunelu běží dál, takže ho nové připojení použije znovu. Spravujete ho pomocí `rdc vscode serve status my-app` a `rdc vscode serve stop my-app`.

| Volba | Popis |
|--------|-------------|
| `--no-open` | Vypíše adresu URL místo otevření prohlížeče |
| `--url-only` | Vypíše jeden řádek s URL pro skripty a drží tunel |
| `--server-provider <id>` | `openvscode` (výchozí) nebo `code-server` |
| `--server-archive <file>` | Nainstaluje server z archivu tar, který už je na stroji, bez internetu |

## Související

- [Repozitáře](/cs/docs/repositories)
- [CLI a serverový agent](/cs/docs/cli-and-server-agent)
- [Tahák](/cs/docs/rdc-cheat-sheet)
- [Řešení potíží](/cs/docs/troubleshooting)
