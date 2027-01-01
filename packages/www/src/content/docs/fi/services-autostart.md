---
title: "Automaattikäynnistys koneen käynnistyessä"
description: "Liitä säilöt ja käynnistä niiden palvelut automaattisesti, kun kone käynnistyy."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: fi
sourceHash: "9bc1fad33a3b86cb"
---

# Automaattikäynnistys koneen käynnistyessä

Ilman automaattikäynnistystä säilöt on liitettävä ja käynnistettävä käsin, kun kone on käynnistetty uudelleen. Kun automaattikäynnistys on käytössä, kone liittää säilön, käynnistää sen Docker-daemonin ja ajaa `up()`-funktion käynnistyksen yhteydessä. Sammutettaessa se ajaa `down()`-funktion, pysäyttää daemonit ja sulkee salatut taltiot.

Automaattikäynnistyksen käyttöönotto tallentaa säilön avaintiedoston koneen levylle. Silloin kuka tahansa, jolla on koneella root-oikeudet, voi liittää säilön ilman levyavainta. Punnitse tätä ensin uhkamalliasi vasten.

## Ota käyttöön ja poista käytöstä

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Levyavain toimii edelleen, kun automaattikäynnistys on käytössä. Käytöstä poistaminen poistaa tallennetun avaimen.

## Koneiden välisen siirron jälkeen

Komennon `repo push` tai `repo pull` tai siirron jälkeen uuden koneen avaintiedosto ei enää vastaa säilöä. Kun automaattikäynnistys on käytössä, `rdc repo up` havaitsee tämän, luo avaintiedoston uudelleen ja tulostaa `Refreshing keyfile credential for <guid>`. Levyavainta ei koskaan muuteta. Kun automaattikäynnistys ei ole käytössä, tarkistus ohitetaan, eikä epäonnistuminen estä käyttöönottoa.

## Toipuminen käynnistyksen jälkeen

Säännöllinen valvontaprosessi palauttaa toimintaan säilöt, jotka pysähtyvät käynnistyksen jälkeen. Katso [Automaattikäynnistys ja toipuminen](/fi/docs/autostart-recovery).

## Aiheeseen liittyvää

- [Palvelut](/fi/docs/services)
- [Automaattikäynnistys ja toipuminen](/fi/docs/autostart-recovery)
- [Säilöt](/fi/docs/repositories)
