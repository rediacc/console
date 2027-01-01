---
title: "Hibaelhárítás: Docker"
description: "Javítsa a rossz Docker-démonon futó konténereket, a hálózat nélküli konténereket, és a Rediacc ügynök frissítése után meghibásodó adattár-démont."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: hu
sourceHash: "baaa161ad9ff5978"
---

# Hibaelhárítás: Docker

Minden adattár saját Docker-démont futtat, amely el van különítve a gazdagéptől és a többi adattártól. A Dockerrel kapcsolatos meglepetések többsége abból ered, hogy rossz démonnal kommunikál, vagy ebből az elkülönítésből.

## A Docker-parancsok rossz démont használnak

Minden adattárnak saját Docker-démonja van. A Docker-parancsokat az adattár shelljén keresztül futtassa, amely a megfelelő démont választja:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

A gazdagép saját Dockerén megjelenő konténerek általában egy Rediaccfile-ban lévő `sudo docker` parancsból származnak. A `sudo` eldobja az adattár démonját kiválasztó környezetet, és a Rediacc blokkolja a hívást. Törölje a `sudo` parancsot: a Rediaccfile függvényei már a szükséges jogosultságokkal futnak.

## Nincs hálózat a `docker run` konténerben

Az adattár shelljében sima `docker run` paranccsal indított konténernek nincs irányítható hálózata, ezért az `apt update`, a `pip install` és a `curl` DNS-hibával meghiúsul. Ez szándékos: az adattárak el vannak különítve egymástól, a `renet compose` paranccsal indított szolgáltatások pedig saját címet kapnak. Egyszeri konténernél adja hozzá a `--network host` kapcsolót:

```bash
docker run --rm --network host -it ubuntu bash
```

Éles szolgáltatásokhoz használjon Rediaccfile-t ([Szolgáltatások](/hu/docs/services)).

## A démon a Rediacc-ügynök frissítése után meghibásodik

Az adattár Docker-konfigurációja minden indításkor újraépül, ezért nem kell migrálni. Indítsa újra az adattár-démonokat a telepített verzióval, egyszerre egy adattárat. Ez minden adattár konténereit újraindítja:

```bash
rdc machine restart-services server-1 --include-docker
```

Ha egy adattár még mindig hibázik, állítsa le és indítsa el, majd olvassa el a gép megállapításait:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Kapcsolódó oldalak

- [Hibaelhárítás](/hu/docs/troubleshooting)
- [Szolgáltatások](/hu/docs/services)
