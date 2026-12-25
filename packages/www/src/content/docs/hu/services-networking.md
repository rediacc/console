---
title: "Szolgáltatások hálózata"
description: "Hogyan kapnak a szolgáltatások saját IP-címet, hogyan érik el egymást a konténerek név alapján, és hogyan viselkednek az újraindítási szabályok."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: hu
sourceHash: "3cc17f5ccb1ce400"
---

# Szolgáltatások hálózata

Minden adattár saját magáncím-tartományt kap, és minden szolgáltatás saját címet ezen belül. A különböző adattárak szolgáltatásai ütközés nélkül használhatják ugyanazokat a portokat, és nem érik el egymást. Hogy a szolgáltatások hogyan válnak elérhetővé a fordított proxyn keresztül, azt lásd: [Hálózatkezelés](/hu/docs/networking).

## A szolgáltatástérkép

Az adattár gyökerében lévő `.rediacc.json` minden szolgáltatásnevet egy **slothoz** rendel, és minden slot egy cím az adattár tartományában:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

A fájlt nem kell kézzel megírni. Az `rdc repo up` minden Rediaccfile-t tartalmazó könyvtárban compose-fájlt keres (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` vagy `compose.yaml`), az új szolgáltatásoknak a következő szabad slotot adja, és elmenti az eredményt.

Egy adattár legfeljebb 61 szolgáltatást tartalmazhat (0–60. slot). A slot az adattár teljes élettartama alatt megtartja a címét, ezért telepítés után ne módosítsa a slotkiosztást.

Minden cím `{SERVICE}_IP` néven jut el a Rediaccfile-hoz, nagybetűs névvel, a kötőjelek helyén aláhúzással: a `listmonk-app` neve `LISTMONK_APP_IP` lesz.

## A szolgáltatások használata a compose-ban

A `renet compose`, amellyel a Rediaccfile a szolgáltatásokat indítja, minden szolgáltatásnál gazdagép-hálózatot állít be. Ne adja hozzá kézzel a `network_mode: host` beállítást. A szolgáltatás figyelhet a `0.0.0.0` vagy a `localhost` címen, így is a saját címére kerül. Másik szolgáltatáshoz a **szolgáltatásnevével** csatlakozzon, amely a megfelelő címre oldódik fel, forkoknál is.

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

Ne írjon `${POSTGRES_IP}` értéket adatbázisban vagy konfigurációs fájlban tárolt kapcsolati karakterláncba. Ez rögzíti a nyers IP-címet, megszünteti a forkok elkülönítését, és az ellenőrzés is elutasítja.

A forkok a szülő aldomainje alatt kapnak útvonalat: `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Az egyéni domainek a forkoknál kimaradnak.

## Újraindítási szabályok

A `restart: always`, `unless-stopped` és `on-failure` biztonsággal a compose-fájlban maradhat. A Rediacc a futó konténereken `restart: no` értékre cseréli őket, így a Docker saját újraindítása nem folytathat elavult állapotból egy konténert ellenőrzőpont készítése és visszaállítása közben. Az eredeti érték a `.rediacc.json` fájlban, a `services.<name>.restart_policy` alatt tárolódik, és egy gépszintű figyelőfolyamat (watchdog) eszerint indítja újra a leállt konténereket.

- A watchdog a leállás után 30 másodpercet vár, hogy ne ütközzön az üzemeltetővel, aki éppen kiadta a `docker stop` parancsot.
- Az `on-failure` csak nem nulla kilépés után indít újra. A tiszta leállás (0-s kilépés) nem hiba, a konténer leállva marad.
- A hideg mentéshez szándékosan leállított konténerek utána újraindulnak, bármi is a szabályuk.
- A `docker inspect` mindig `no` értéket mutat. A valódi szándék a `.rediacc.json` fájlban mentett szabály.
- Az elavult mentett szabály az `rdc repo up` újbóli futtatásával javítható, amely újra létrehozza a konténert.

## A bridge-hálózat ki van kapcsolva

Az adattár Docker-démonjának nincs bridge-hálózata. Az adattár shelljében kiadott egyszerű `docker run <image>` elindul, de a konténernek nincs DNS-e és kimenő hozzáférése, mert különben megkerülné az adattárak közötti elkülönítést. A szolgáltatásokhoz használja a `renet compose` parancsot. Eseti hibakereséshez adja meg a `--network host` kapcsolót:

```bash
docker run --rm --network host -it ubuntu bash
```

## Kapcsolódó oldalak

- [Szolgáltatások](/hu/docs/services)
- [Hálózatkezelés](/hu/docs/networking)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
