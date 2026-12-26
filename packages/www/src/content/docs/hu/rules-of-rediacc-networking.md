---
title: "Hálózati szabályok"
description: "Szolgáltatáscímek, szolgáltatásnevek, útvonalak, porttovábbítás és tárolás egy Rediacc adattáron belül."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: hu
sourceHash: "14e2002d10d33c8b"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Hálózati szabályok

Minden adattárnak saját Docker-démonja és saját privát címtartománya van, és minden szolgáltatás egy címet kap belőle. Ezek a szabályok leírják, hogyan találják meg egymást a szolgáltatások, hogyan jut el hozzájuk kívülről a forgalom, és hol tárolódnak az adataik.

## Címek és elkülönítés

- **Szolgáltatásonként egy cím.** A szolgáltatások a `0.0.0.0` vagy a `localhost` címhez kötődnek, és mindegyik így is a saját címére kerül. A `${SERVICE_IP}` címhez kötés továbbra is működik, de nem szükséges.
- **Az állapotellenőrzések** használhatják a `localhost` vagy a `${SERVICE_IP}` címet.
- **Adattárak között nem fordulhat elő portütközés.**
- **Az adattárak nem érik el egymást.** Az adattár saját tartományán kívüli címekre irányuló kapcsolatok le vannak tiltva. A forkot is kezeli a rendszer: a szülő címeire irányuló kapcsolatai a fork saját szolgáltatásaihoz érkeznek, így az adatok saját másolatát olvassa, soha nem a szülőét.
- **A sima `docker run` hálózat nélküli.** Az adattár démonja letiltja a híd típusú hálózatot, ezért a kézzel indított konténernek nincs hálózati hozzáférése. Használja a `renet compose` parancsot, vagy egyszeri konténernek adja meg a `--network host` kapcsolót.

## Szolgáltatásnevek

A szolgáltatások compose-szolgáltatásnév alapján kapcsolódnak egymáshoz, például `db` vagy `redis`. Minden név a megfelelő címre oldódik fel az adattáron belül. A Docker saját DNS-nevei gazdagép-hálózatban nem működnek.

Ne tároljon `${DB_IP}` értéket vagy nyers címeket fájlokban vagy adatbázisokban. A fork átirányítja a szülő címeit, de csak egy generáció mélységig: egy fork forkja még mindig sehová nem vezető címeket tartalmaz. A nevek mindig helyesen oldódnak fel.

## Útvonalak

A compose-szolgáltatás neve az útvonal URL-jének első része.

| Adattár | URL |
|------------|-----|
| Eredeti | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

A forkok a szülő helyettesítő karakteres tanúsítványát használják, így nem kell nekik új tanúsítvány. Az egyéni domainek Traefik-címkéket használnak, és az eredeti adattárhoz tartoznak, ezért nem forkbarátok. A domain és a TLS beállítása a [Nyilvános forgalom beállítása](/hu/docs/setup-infrastructure) oldalon található.

A nem HTTP-s portokat címkékkel továbbítsa:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Tárolás

- Minden, amit a Docker tárol, a lemezképeket, a névvel ellátott köteteket és a konténerrétegeket is beleértve, a titkosított adattáron belül van. Az adattárral együtt készül róla mentés és fork.
- Az áttekinthetőség érdekében a `${REDIACC_WORKING_DIR}` alatti bind csatolások ajánlottak. A névvel ellátott kötetek is biztonságosak.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- A pillanatképek a teljes adattárat rögzítik, a bind csatolt adatokat is.
- A datastore rögzített méretű pool. Az `rdc machine status <machine> --system` mutatja a szabad helyet. A bővítéséhez lásd: [A datastore bővítése](/hu/docs/setup-datastore#grow-a-datastore).

## Kapcsolódó oldalak

- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Hálózatkezelés](/hu/docs/networking)
- [Szolgáltatások](/hu/docs/services)
