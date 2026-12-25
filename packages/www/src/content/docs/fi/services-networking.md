---
title: "Palvelujen verkko"
description: "Miten palvelut saavat omat IP-osoitteensa, miten kontit tavoittavat toisensa nimellä ja miten uudelleenkäynnistyskäytännöt toimivat."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: fi
sourceHash: "3cc17f5ccb1ce400"
---

# Palvelujen verkko

Jokainen säilö saa oman yksityisen osoitealueensa, ja jokainen palvelu saa siitä oman osoitteen. Eri säilöjen palvelut voivat käyttää samoja portteja ilman ristiriitoja eivätkä tavoita toisiaan. Palvelujen julkaisemisesta käänteisen välityspalvelimen kautta kerrotaan sivulla [Verkko](/fi/docs/networking).

## Palvelukartta

Säilön juuressa oleva `.rediacc.json` liittää jokaisen palvelun nimen **paikkaan** (slot), ja jokainen paikka on yksi osoite säilön osoitealueella:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Tiedostoa ei tarvitse kirjoittaa käsin. `rdc repo up` etsii compose-tiedoston (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` tai `compose.yaml`) jokaisesta hakemistosta, jossa on Rediaccfile, lisää uudet palvelut seuraavaan vapaaseen paikkaan ja tallentaa tuloksen.

Yhdessä säilössä on enintään 61 palvelua (paikat 0–60). Paikka säilyttää osoitteensa säilön koko elinajan, joten älä muuta paikkamäärityksiä käyttöönoton jälkeen.

Jokainen osoite viedään Rediaccfile-tiedostolle muuttujana `{SERVICE}_IP`, jossa nimi on isoilla kirjaimilla ja väliviivat on muutettu alaviivoiksi: `listmonk-app` muuttuu muotoon `LISTMONK_APP_IP`.

## Palvelujen käyttö composessa

`renet compose`, komento, jolla Rediaccfile käynnistää palvelut, asettaa jokaiselle palvelulle isäntäverkon. Älä lisää `network_mode: host` -asetusta käsin. Palvelu voi sitoutua osoitteeseen `0.0.0.0` tai `localhost` ja päätyy silti omaan osoitteeseensa. Ota yhteys toiseen palveluun sen **palvelunimellä**, joka johtaa oikeaan osoitteeseen, myös haaraumissa.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Älä kirjoita `${POSTGRES_IP}`-muuttujaa yhteysmerkkijonoihin, jotka tallennetaan tietokantoihin tai asetustiedostoihin. Silloin raaka IP-osoite jää kiinteäksi, haaraumien eristys rikkoutuu ja tarkistus epäonnistuu.

Haaraumat saavat reitit emon aliverkkotunnuksen alle, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Omia verkkotunnuksia ei käytetä haaraumissa.

## Uudelleenkäynnistyskäytännöt

`restart: always`, `unless-stopped` ja `on-failure` voi turvallisesti jättää compose-tiedostoon. Rediacc korvaa ne käynnissä olevissa konteissa arvolla `restart: no`, jotta Dockerin oma uudelleenkäynnistys ei voi käynnistää konttia vanhentuneesta tilasta tarkistuspisteen ja palautuksen aikana. Alkuperäinen arvo tallennetaan tiedostoon `.rediacc.json` kohtaan `services.<name>.restart_policy`, ja konetason vahtikoira käynnistää pysähtyneet kontit uudelleen sen mukaisesti.

- Vahtikoira odottaa pysähtymisen jälkeen 30 sekuntia, ettei se taistele juuri `docker stop` -komennon ajanutta ylläpitäjää vastaan.
- `on-failure` käynnistää uudelleen vain, jos paluukoodi on muu kuin nolla. Hallittu pysäytys (paluukoodi 0) ei ole virhe, ja kontti pysyy pysäytettynä.
- Kylmävarmuuskopiota varten tarkoituksella pysäytetyt kontit käynnistetään jälkeenpäin uudelleen käytännöstä riippumatta.
- `docker inspect` näyttää aina arvon `no`. Todellinen tarkoitus on tiedostoon `.rediacc.json` tallennettu käytäntö.
- Vanhentunut tallennettu käytäntö korjataan ajamalla `rdc repo up` uudelleen, jolloin kontti luodaan uudelleen.

## Siltaverkko on pois käytöstä

Säilön Docker-daemonilla ei ole siltaverkkoa. Pelkkä `docker run <image>` säilön komentotulkissa käynnistyy, mutta kontilla ei ole DNS:ää eikä yhteyksiä ulospäin, koska se muuten ohittaisi säilöjen välisen eristyksen. Käytä palveluihin komentoa `renet compose`. Tilapäistä virheenselvitystä varten anna valitsin `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Aiheeseen liittyvää

- [Palvelut](/fi/docs/services)
- [Verkko](/fi/docs/networking)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
