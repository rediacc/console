---
title: "Työkalut"
description: "Synkronoi tiedostoja, avaa päätteitä, tunneloi portteja ja yhdistä VS Code koneisiin ja säilöihin SSH:n yli."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: fi
sourceHash: "968cd9b127ce6f47"
---

# Työkalut

Näillä komennoilla hoituu päivittäinen työ koneilla ja säilöissä: `repo sync` siirtää tiedostoja, `term` avaa komentotulkkeja, `repo logs` ja `repo exec` tavoittavat kontit ja `vscode` avaa editorin. Ne kaikki toimivat SSH:n yli. CLI:n omat päivitykset kuvataan sivulla [Asennus](/fi/docs/installation).

## Synkronoi tiedostoja

`repo sync` käyttää rsynciä SSH:n yli. Etäpolut ovat suhteellisia säilön liitoskohtaan.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

Lähetyksessä `--local` hyväksyy useita polkuja. `--remote` ja `--remote-file` sulkevat toisensa pois, ja `--remote-file` ottaa täsmälleen yhden paikallisen tiedoston.

| Valitsin | Kuvaus |
|--------|-------------|
| `--dry-run` | Esikatselee muutokset siirtämättä mitään |
| `--mirror` | Poistaa kohteen ylimääräiset tiedostot; vain kun lähde on hakemisto |
| `--verify` | Varmistaa tarkistussummat siirron jälkeen |
| `--exclude <patterns...>` | Ohittaa kuvioita vastaavat polut |

## Avaa pääte

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Koneen nimi avaa komentotulkin palvelimella. Säilön nimi avaa komentotulkin säilön hiekkalaatikon sisällä, ja `DOCKER_HOST` osoittaa säilön omaan daemoniin, joten `docker ps` näyttää vain sen kontit. `-c` ajaa yhden komennon ja sulkee yhteyden.

## Kontit

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Molemmissa komennoissa kontti nimetään valitsimella `-c`. `repo logs` ottaa lisäksi valitsimet `--lines <n>` ja `--timestamps`. `repo exec` ottaa valitsimen `-i`, joka pitää vakiosyötteen auki (komentotulkki tarvitsee sitä), sekä valitsimen `-u <user>`.

Koneen kaikkien konttien tilan näet komennolla `rdc machine status server-1 --containers`.

## Ohjaa portti edelleen

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunneli avaa paikallisen portin, joka johtaa konttiin. Ilman valitsinta `--port` komento tunnistaa yksittäisen käynnissä olevan kontin portin.

## Käytä VS Codea

Asenna [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) -laajennus ja aja sitten:

```bash
rdc vscode connect my-app
```

Komento etsii VS Coden, kirjoittaa SSH-asetukset ja avaa Remote SSH -ikkunan säilön polkuun. Aiheeseen liittyvät komennot:

`rdc vscode list` näyttää sen luomat yhteydet, `rdc vscode cleanup --all` poistaa ne kaikki, `-c <name>` poistaa yhden ja `rdc vscode check` tarkistaa VS Coden ja laajennuksen.

### VS Code selaimessa

Jos koneellasi ei ole VS Codea, käynnistä editori säilön hiekkalaatikossa ja avaa se millä tahansa selaimella:

```bash
rdc vscode connect my-app --browser
```

Editoripalvelin asennetaan koneelle kerran, ja se toimii hiekkalaatikon sisällä, joten tiedostopuu ja pääte näkevät täsmälleen saman kuin säilö. SSH-tunneli ja istuntokohtainen URL-osoite avaavat selaimen. Palvelin jää käyntiin tunnelin sulkeuduttua, joten uusi yhteys käyttää sitä uudelleen. Hallitse sitä komennoilla `rdc vscode serve status my-app` ja `rdc vscode serve stop my-app`.

| Valitsin | Kuvaus |
|--------|-------------|
| `--no-open` | Tulostaa URL-osoitteen selaimen avaamisen sijaan |
| `--url-only` | Tulostaa yhden URL-rivin skripteille ja pitää tunnelin auki |
| `--server-provider <id>` | `openvscode` (oletus) tai `code-server` |
| `--server-archive <file>` | Asentaa koneella jo olevasta tar-paketista ilman internetyhteyttä |

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent)
- [RDC CLI -pikaohje](/fi/docs/rdc-cheat-sheet)
- [Vianmääritys](/fi/docs/troubleshooting)
