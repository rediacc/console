---
title: "Compose-fájlok átállítása"
description: "Igazítsa a docker-compose.yml fájlt egy Rediacc adattárhoz: gazdagép-hálózat, szolgáltatásnevek és automatikus kötés."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: hu
sourceHash: "c83e1490d45712ec"
---

# Compose-fájlok átállítása

Minden adattár saját Docker-démont futtat, és minden szolgáltatása saját címet kap. A hagyományos Dockerhez írt compose-fájlból néhány dolgot törölni kell, mielőtt a `renet compose` alatt futhatna, amely a Rediacc-ügynök szolgáltatásokat indító parancsa. Hozzáadni semmit sem kell.

Az `rdc repo import-check` felsorolja a compose-fájlban szükséges módosításokat, az adattár által alkalmazott szabályok alapján ellenőrizve. Lásd: [Először ellenőrizze az alkalmazást](/hu/docs/migration#check-the-app-first).

## Előtte és utána

Hagyományos fájl:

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

Adattár-fájl:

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

## Mi változik

1. **Törölje a `ports:` leképezéseket.** A gazdagép-hálózat figyelmen kívül hagyja őket. Ha egy szolgáltatást HTTP-n szeretne közzétenni, adja hozzá a `rediacc.service_port` címkét. A TCP- és UDP-továbbítás a `rediacc.tcp_ports` és a `rediacc.udp_ports` címkét használja.
2. **Törölje a `network_mode` beállítást.** A `renet compose` minden szolgáltatásnál gazdagép-hálózatot állít be.
3. **Tartsa meg az újraindítási szabályokat.** A rendszer automatikusan kezeli őket, a leállt konténereket pedig egy felügyelő folyamat állítja helyre.
4. **Szolgáltatásnév alapján csatlakozzon.** Minden szolgáltatásnév a megfelelő címre oldódik fel az adattáron belül, például `postgres` vagy `redis`. A kapcsolati karakterláncokban lévő nyers IP-címek, különösen az adatbázisokban vagy konfigurációs fájlokban tároltak, megtörik a fork elkülönítését. A nevek minden forkban helyesen oldódnak fel.
5. **A kötést hagyja békén.** A szolgáltatás figyelhet a `0.0.0.0` vagy a `localhost` címen, és így is a saját címére kerül. Adattárak között nem fordulhat elő portütközés.

A szolgáltatás címe `{SERVICE}_IP` néven is elérhető: a szolgáltatás neve nagybetűkkel, a kötőjelek aláhúzásra cserélve. A `listmonk-app` szolgáltatásból `LISTMONK_APP_IP` lesz. Nem kötelező kifejezetten ehhez a címhez kötni.

## Tiltott beállítások

A rendszer elutasítja a `privileged: true`, a `pid: host` és az `ipc: host` beállítást, valamint a rendszerútvonalakra mutató gazdagép-csatolásokat. Ne állítsa be azokat a címkéket, amelyeket a `renet compose` illeszt be, például a `rediacc.service_ip` címkét. A kézzel beállítandó címkék az [Útválasztási címkék](/hu/docs/networking-labels) oldalon vannak felsorolva.

## Az eredmény ellenőrzése

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Ha egy szolgáltatás rendellenesen viselkedik, ellenőrizze, hogy a `renet compose` indította, nem a `docker compose`.

## Kapcsolódó oldalak

- [Átállási útmutató](/hu/docs/migration)
- [Szolgáltatások](/hu/docs/services-networking) a címek kiosztásáról
- [Hálózatkezelés](/hu/docs/networking) az útvonalakról és domainekről
- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
