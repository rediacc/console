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
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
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

Varmenteet tulevat Let's Encryptiltä, joka sallii 50 uutta varmennetta rekisteröityä verkkotunnusta kohti viikossa. Se, kuinka nopeasti raja tulee vastaan, riippuu [Cloudflare-tunnuksesta](/fi/docs/networking-tls#configure-issuance):

- **Tunnuksen kanssa** jokainen säilö saa ensimmäisessä käyttöönotossaan yhden jokerimerkkivarmenteen, ja sen haaraumat käyttävät sitä. 50 uutta säilöä yhden verkkotunnuksen alla viikossa täyttää rajan.
- **Ilman tunnusta** jokainen osoite saa oman varmenteen, joten uusi haarauma pyytää yhden jokaista verkkopalvelua kohti. 50 uutta osoitetta viikossa täyttää rajan.

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking)
- [Rajat ja kiintiöt](/fi/docs/limits)
