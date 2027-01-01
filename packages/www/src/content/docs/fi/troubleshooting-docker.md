---
title: "Vianmääritys: Docker"
description: "Korjaa väärässä Docker-daemonissa olevat kontit, verkottomat kontit ja säilön daemon, joka vikaantuu Rediacc-agentin päivityksen jälkeen."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: fi
sourceHash: "baaa161ad9ff5978"
---

# Vianmääritys: Docker

Jokainen säilö ajaa omaa Docker-daemoniaan, joka on eristetty isännästä ja muista säilöistä. Useimmat Docker-yllätykset johtuvat väärän daemonin käyttämisestä tai tästä eristyksestä.

## Docker-komennot käyttävät väärää daemonia

Jokaisella säilöllä on oma Docker-daemon. Aja Docker-komennot säilön komentotulkin kautta, joka valitsee oikean daemonin:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Isännän omassa Dockerissa näkyvät kontit ovat yleensä peräisin Rediaccfilessä olevasta `sudo docker` -komennosta. `sudo` pudottaa ympäristön, joka valitsee säilön daemonin, ja Rediacc estää kutsun. Poista `sudo`: Rediaccfilen funktiot ajetaan jo tarvitsemillaan oikeuksilla.

## Ei verkkoa `docker run` -kontissa

Säilön komentotulkissa pelkällä `docker run` -komennolla käynnistetyllä kontilla ei ole reititettävää verkkoa, joten `apt update`, `pip install` ja `curl` epäonnistuvat DNS-virheeseen. Tämä on tarkoituksellista: säilöt on eristetty toisistaan, ja `renet compose` -komennolla käynnistetyt palvelut saavat omat osoitteensa. Kertaluonteiselle kontille lisää `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Käytä tuotantopalveluihin Rediaccfileä ([Palvelut](/fi/docs/services)).

## Daemon vikaantuu Rediacc-agentin päivityksen jälkeen

Säilön Docker-konfiguraatio rakennetaan uudelleen jokaisen käynnistyksen yhteydessä, joten siirtoa ei tarvita. Käynnistä säilöjen daemonit uudelleen asennettuun versioon yksi säilö kerrallaan. Tämä käynnistää kunkin säilön kontit uudelleen:

```bash
rdc machine restart-services server-1 --include-docker
```

Jos jokin säilö yhä vikaantuu, pysäytä ja käynnistä se ja lue sitten koneen havainnot:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Aiheeseen liittyvää

- [Vianmääritys](/fi/docs/troubleshooting)
- [Palvelut](/fi/docs/services)
