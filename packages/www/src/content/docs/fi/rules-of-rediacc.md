---
title: "Rediaccin säännöt"
description: "Käytännöt, joita sovelluksen on noudatettava toimiakseen Rediacc-säilössä: Rediaccfile, compose, käyttöönotto ja yleiset virheet."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: fi
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediaccin säännöt

Jokainen säilö toimii eristetyssä ympäristössä, jolla on oma Docker-daemon, salattu taltio ja oma osoitealue. Tämän sivun sääntöjä noudattava sovellus toimii siellä ilman muutoksia. Verkolla, tallennustilalla, live-migraatiolla ja tietoturvalla on omat sivunsa.

## Rediaccfile

- Jokainen säilö tarvitsee `Rediaccfile`-tiedoston, bash-skriptin, jossa on elinkaarifunktiot.
- `up()` käynnistää palvelut ja `down()` pysäyttää ne. `info()` on valinnainen ja raportoi tilan.
- Tiedosto ladataan suoraan komentotulkkiin, joten se voi käyttää sekä komentotulkin muuttujia että ympäristömuuttujia.

| Muuttuja | Kuvaus |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Liitetyn säilön juurihakemisto |
| `REDIACC_NETWORK_ID` | Säilön eristetyn ympäristön tunniste |
| `REDIACC_REPOSITORY` | Säilön GUID |
| `{SVCNAME}_IP` | Palvelun osoite, palvelun nimi isoilla kirjaimilla |

Pienin esimerkki:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Käytä `renet compose` -komentoa, älä koskaan `docker compose` -komentoa.** Se on koneen Rediacc-agentin komento, ja se ottaa käyttöön verkkoeristyksen, isäntäverkon, palvelukohtaiset osoitteet ja palvelujen labelit.
- **Älä aseta `network_mode`-asetusta.** Isäntäverkko pakotetaan jokaiselle palvelulle.
- **Älä aseta labeleita, jotka `renet compose` lisää**, kuten `rediacc.service_ip`. Käsin asetettavat labelit on lueteltu sivulla [Reitityslabelit](/fi/docs/networking-labels).
- **`ports:`-määritykset jätetään huomiotta.** Lisää `rediacc.service_port` HTTP-reittiä varten (ilman sitä palvelu ei saa reittiä) ja `rediacc.tcp_ports` tai `rediacc.udp_ports` muiden porttien välittämiseen.
- **Älä käynnistä palveluita pelkällä `docker run` -komennolla.** Tällainen kontti poistetaan, kun kone käynnistetään uudelleen tai säilö pysäytetään, samoin kaikki, mitä se on kirjoittanut Docker-taltion ulkopuolelle. `up()`-funktion käynnistämät Compose-palvelut luodaan uudelleen seuraavassa käynnistyksessä.
- **Uudelleenkäynnistyskäytännöt ovat turvallisia.** Niitä hallitaan automaattisesti, ja pysähtyneet kontit palautetaan käyntiin.
- **Vaaralliset asetukset hylätään.** `privileged: true`, `pid: host`, `ipc: host` ja isäntäkoneen järjestelmäpolkujen bind-liitokset epäonnistuvat sekä composessa että Docker API:ssa.

Jokaisen kontin sisällä `SERVICE_IP` sisältää kontin oman osoitteen ja `REDIACC_NETWORK_ID` säilön ympäristön tunnisteen.

## Käyttöönotto

| Komento | Vaikutus |
|---------|--------|
| `rdc repo up` | Liittää taltion tarvittaessa ja ajaa sitten `up()`-funktion |
| `rdc repo down` | Ajaa `down()`-funktion; `--unmount` myös pysäyttää sovelluksen Dockerin ja lukitsee taltion |
| `rdc repo fork` | Luo eristetyn kopion, jolla on oma GUID ja ympäristö; valmis sekunneissa koosta riippumatta, koska se jakaa muuttumattomat tiedot alkuperäisen kanssa |
| `rdc repo promote <fork>` | Korvaa alkuperäisen tiedot haarauman tiedoilla ja säilyttää sen identiteetin; vanhat tiedot jäävät varahaaraumaksi, ja sen `promote` palauttaa ne |

Käyttöönoton jälkeen `repo up` ja `repo fork --up` tulostavat URL-mallin jokaiselle palvelulle, jolla on label `rediacc.service_port`. Reitit aktivoituvat muutaman sekunnin kuluttua. Kehitysympäristöissä näkyvä varoitus ”Proxy is not running” on vain tiedoksi.

Testatun haarauman ylentäminen on turvallinen päivitystapa: haarauta, päivitä haarauma, varmista toiminta ja ylennä.

## Yleiset virheet

| Virhe | Tee näin |
|---------|---------|
| `docker compose` Rediaccfilessä | `renet compose` |
| `privileged: true` | Ei tarpeen. Palvelu pyytää yksittäisiä capabilityja [labelilla tai `cap_add`-kohdalla](/fi/docs/services-privileges#capability-labels) |
| Kiinteät IP-osoitteet tallennetussa konfiguraatiossa | Palvelujen nimet, jotka ratkeavat oikein jokaisessa haaraumassa |
| `rdc term connect -c` epäonnistuvan komennon kiertämiseen | Ilmoita virheestä komennolla `rdc feedback report` |
| Jäänteet vanhanmallisen poiston jälkeen | `rdc machine prune <machine>` |

## Aiheeseen liittyvää

- [Verkkosäännöt](/fi/docs/rules-of-rediacc-networking): osoitteet, reitit ja tallennustila
- [Live-migraation säännöt](/fi/docs/rules-of-rediacc-criu): tarkistuspiste ja palautus
- [Tietoturvasäännöt](/fi/docs/rules-of-rediacc-security): salaus, hiekkalaatikko ja isäntäkoneen käytännöt
- [Palvelut](/fi/docs/services)
- [Siirto-opas](/fi/docs/migration)
