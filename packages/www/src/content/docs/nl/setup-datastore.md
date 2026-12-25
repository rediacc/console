---
title: "Datastores"
description: "De opslagpool met versleutelde repository's op maat maken, vergroten en er een backend voor kiezen."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: nl
sourceHash: "8b5c69a747065ee2"
---

# Datastores

Een datastore is de opslagpool op een machine die haar versleutelde repository's bevat. `rdc machine setup` maakt standaard een lokale datastore aan, op de eigen schijf van de server. Die backend past bij bijna elke deployment op één machine en heeft niets buiten de server nodig.

## De grootte van de datastore bepalen

`--datastore-size` bij `rdc machine setup` accepteert een percentage van de beschikbare schijf (`95%`, de standaard) of een vaste grootte zoals `50G` of `1T`. Repository's krijgen hun grootte apart bij `repo create` en kunnen tijdens het draaien groeien, dus u hoeft niet te ruim te reserveren.

Controleer de vrije ruimte op een machine:

```bash
rdc machine status server-1 --system
```

## Een datastore vergroten

Vergroot de datastore terwijl ze online is, met de naam die `rdc datastore list` toont:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Volumes van repository's binnen de datastore vergroot u apart met `rdc repo expand` (draaiend) of `rdc repo resize` (gestopt).

## Ceph gebruiken voor gedeelde opslag

Voor gedeelde of uitschaalbare opslag maakt u de datastore in plaats daarvan op een extern Ceph-cluster aan. De datastore staat dan op een Ceph-blokimage (RBD), kan tussen machines verhuizen, en forks erop zijn net zo snel als op een lokale datastore.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Optie | Beschrijving |
|--------|-------------|
| `--backend <type>` | `local` (op de eigen schijf van de machine, blijft op de machine) of `rbd` (Ceph, verplaatsbaar tussen machines) |
| `--pool <name>` | Ceph-pool, standaard `rbd` |
| `--image <name>` | Naam van de RBD-image, standaard de naam van de datastore |
| `--cluster <name>` | De datastore aan een Kubernetes-cluster binden; ze bevat dan alleen Kubernetes-repository's |

In de configuratie staan alleen de namen van de pool en de image. Ceph-keyrings blijven op de machines.

## Een repository op een benoemde datastore aanmaken

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Een datastore verplaatsen of buiten gebruik stellen

| Taak | Opdracht |
|------|---------|
| Toestand tonen | `rdc datastore status <datastore>` |
| Aan een andere machine koppelen | `rdc datastore attach <datastore> --to <machine>` |
| Van de machine loskoppelen | `rdc datastore detach <datastore>` |
| Een datastore forken | `rdc datastore fork <datastore> --tag <tag>` |
| Verwijderen | `rdc datastore delete <datastore>` |

## Gerelateerd

- [Machine instellen](/nl/docs/setup) voor de start met drie opdrachten
- [Architectuur](/nl/docs/architecture) voor een vergelijking van de twee backends
- [Kubernetes](/nl/docs/kubernetes) voor clusters en persistente volumes
- [Repository's](/nl/docs/repositories) voor het aanmaken van repository's en het wijzigen van hun grootte
