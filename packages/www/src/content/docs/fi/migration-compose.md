---
title: "Compose-tiedostojen siirtäminen"
description: "Sovita docker-compose.yml Rediacc-säilöön: isäntäverkko, palvelujen nimet ja automaattinen sidonta."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: fi
sourceHash: "c83e1490d45712ec"
---

# Compose-tiedostojen siirtäminen

Jokainen säilö ajaa omaa Docker-daemoniaan, ja jokainen sen palvelu saa oman osoitteen. Tavalliselle Dockerille kirjoitetusta compose-tiedostosta täytyy poistaa muutama asia, ennen kuin se toimii Rediacc-agentin komennolla `renet compose`, joka käynnistää palvelut. Mitään ei tarvitse lisätä.

`rdc repo import-check` luettelee muutokset, joita compose-tiedosto tarvitsee, tarkistettuna säilöä koskevia sääntöjä vasten. Katso [Tarkista sovellus ensin](/fi/docs/migration#check-the-app-first).

## Ennen ja jälkeen

Perinteinen tiedosto:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Säilön tiedosto:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Mikä muuttuu

1. **Poista `ports:`-määritykset.** Isäntäverkko ohittaa ne. Jos haluat julkaista palvelun HTTP:n kautta, lisää label `rediacc.service_port`. TCP- ja UDP-välitys käyttävät labeleita `rediacc.tcp_ports` ja `rediacc.udp_ports`.
2. **Poista `network_mode`.** `renet compose` asettaa isäntäverkon jokaiselle palvelulle.
3. **Pidä uudelleenkäynnistyskäytännöt.** Ne hoidetaan automaattisesti, ja valvontaprosessi käynnistää pysähtyneet kontit uudelleen.
4. **Yhdistä palvelun nimellä.** Jokainen palvelun nimi, esimerkiksi `postgres` tai `redis`, ratkeaa säilön sisällä oikeaan osoitteeseen. Pelkät IP-osoitteet yhteysmerkkijonoissa, etenkin tietokantoihin tai konfiguraatiotiedostoihin tallennetut, rikkovat haaraumien eristyksen. Nimet ratkeavat oikein jokaisessa haaraumassa.
5. **Älä puutu sidontaan.** Palvelu voi kuunnella osoitetta `0.0.0.0` tai `localhost` ja päätyy silti omaan osoitteeseensa. Säilöjen välisiä porttiristiriitoja ei voi syntyä.

Palvelun osoite on saatavilla myös muuttujana `{SERVICE}_IP`: palvelun nimi isoilla kirjaimilla ja yhdysmerkit korvattuina alaviivoilla. Palvelun `listmonk-app` muuttuja on `LISTMONK_APP_IP`. Nimenomainen sidonta siihen on valinnaista.

## Estetyt asetukset

`privileged: true`, `pid: host`, `ipc: host` ja isännän bind-liitokset järjestelmäpolkuihin hylätään. Älä aseta labeleita, jotka `renet compose` lisää, kuten `rediacc.service_ip`. Käsin asetettavat labelit on lueteltu sivulla [Reitityslabelit](/fi/docs/networking-labels).

## Tarkista tulos

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Jos jokin palvelu toimii väärin, varmista, että se käynnistettiin komennolla `renet compose` eikä `docker compose`.

## Aiheeseen liittyvää

- [Siirto-opas](/fi/docs/migration)
- [Palvelujen verkko](/fi/docs/services-networking), osoitteiden jakaminen
- [Verkko](/fi/docs/networking), reitit ja verkkotunnukset
- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
