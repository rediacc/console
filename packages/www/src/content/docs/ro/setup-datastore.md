---
title: "Datastore-uri"
description: "Dimensionați, măriți și alegeți un backend pentru spațiul de stocare care conține depozitele criptate."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ro
sourceHash: "8b5c69a747065ee2"
---

# Datastore-uri

Un datastore este spațiul de stocare de pe un sistem care conține depozitele lui criptate. `rdc machine setup` creează implicit un datastore local, pe discul propriu al serverului. Acest backend se potrivește aproape oricărei implementări pe un singur sistem și nu are nevoie de nimic în afara serverului.

## Dimensionarea datastore-ului

`--datastore-size` la `rdc machine setup` primește un procent din discul disponibil (`95%`, valoarea implicită) sau o dimensiune absolută, de exemplu `50G` sau `1T`. Depozitele sunt dimensionate separat, la `repo create`, și pot crește în timp ce rulează, deci nu este nevoie de supraprovizionare.

Verificați spațiul liber de pe un sistem:

```bash
rdc machine status server-1 --system
```

## Mărirea unui datastore

Redimensionați fără oprire, indicând datastore-ul cu numele afișat de `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Volumele depozitelor din datastore se măresc separat, cu `rdc repo expand` (depozit pornit) sau `rdc repo resize` (depozit oprit).

## Ceph pentru stocare partajată

Pentru stocare partajată sau scalabilă orizontal, creați în schimb datastore-ul pe un cluster Ceph extern. Datastore-ul se află pe o imagine de bloc Ceph (RBD), poate fi mutat între sisteme, iar forkurile pe el sunt la fel de rapide ca pe un datastore local.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opțiune | Descriere |
|--------|-------------|
| `--backend <type>` | `local` (pe discul propriu al sistemului, rămâne pe sistem) sau `rbd` (Ceph, poate fi mutat între sisteme) |
| `--pool <name>` | Pool-ul Ceph, implicit `rbd` |
| `--image <name>` | Numele imaginii RBD, implicit numele datastore-ului |
| `--cluster <name>` | Leagă datastore-ul de un cluster Kubernetes; datastore-ul conține atunci numai depozite Kubernetes |

Configurația păstrează numai numele pool-ului și al imaginii. Keyring-urile Ceph rămân pe sisteme.

## Crearea unui depozit într-un datastore anume

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Mutarea sau retragerea unui datastore

| Sarcină | Comandă |
|------|---------|
| Afișarea stării | `rdc datastore status <datastore>` |
| Atașarea la alt sistem | `rdc datastore attach <datastore> --to <machine>` |
| Detașarea de la sistem | `rdc datastore detach <datastore>` |
| Fork al unui datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Ștergere | `rdc datastore delete <datastore>` |

## Pagini conexe

- [Configurarea sistemului](/ro/docs/setup), pentru configurarea în trei comenzi
- [Arhitectură](/ro/docs/architecture), pentru comparația dintre cele două backenduri
- [Kubernetes](/ro/docs/kubernetes), pentru clustere și volume persistente
- [Depozite](/ro/docs/repositories), pentru crearea și redimensionarea depozitelor
