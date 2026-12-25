---
title: "Portit, reitit ja varmenteet"
description: "Mitkä portit Rediacc avaa, miten avataan lisää ja mitä rajoja HTTPS-reiteillä ja varmenteilla on."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: fi
sourceHash: "773739ef8badfe13"
---

# Portit, reitit ja varmenteet

Kone ei avaa yhtään porttia ennen kuin sille on määritetty julkinen IP-osoite komennolla `rdc machine infra set <machine> --public-ipv4 <ip>`. Sen jälkeen auki on pieni kiinteä joukko portteja, ja kaikki muut pysyvät suljettuina, kunnes ne avataan erikseen.

## Oletuksena avoimet portit

| Portti | Protokolla | Käyttötarkoitus |
|---|---|---|
| 80 | TCP | HTTP, Traefik käsittelee |
| 443 | TCP | HTTPS, Traefik käsittelee |
| 10000-10010 | TCP | Alue Rediaccin hallinnoimalle TCP-edelleenohjaukselle |

Portit 80 ja 443 eroavat raaoista TCP-porteista. Käänteinen välityspalvelin vertaa jokaista pyyntöä erikseen määriteltyyn reititystauluun. Pyyntö verkkotunnukseen, jolle ei ole määritetty palvelua, saa vastauksen 404 eikä koskaan päädy sovelluskoodiin.

## Avaa toinen portti

Tietokantojen, välimuistien, viestivälittäjien, DNS:n ja sähköpostin portit ovat oletuksena suljettuja. Yksittäisen palvelun portin voit avata lisäämällä labelit sen compose-tiedostoon:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Portin avaaminen koneen kaikille palveluille:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Vältä tietokanta- ja välimuistiporttien avaamista ulospäin. Verkkopalvelut käyttävät automaattisia HTTPS-reittejä, ja tallennuspalvelut pysyvät sisäisinä.

## HTTPS-reitit ja varmenteet

Jokainen palvelu, jolla on label `rediacc.service_port`, saa automaattisesti yhden HTTPS-reitin. Reittien määrää rajoittaa vain säilön 61 palvelun yläraja.

Jokerimerkkivarmenteet myönnetään säilökohtaisesti ensimmäisen käyttöönoton yhteydessä Let's Encryptin kautta DNS-01-haasteella. Let's Encrypt sallii 50 varmennetta rekisteröityä verkkotunnusta kohti viikossa. Koska jokainen säilö saa yhden jokerimerkkivarmenteen, raja tulee vastaan, kun yhden verkkotunnuksen alle luodaan viikossa vähintään 50 säilöä. Haaraumat käyttävät emosäilönsä varmennetta eivätkä kuluta kiintiötä lainkaan.

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking)
- [Rajat ja kiintiöt](/fi/docs/limits)
