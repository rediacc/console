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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Een extra lokale datastore, een die `rdc datastore list` toont, wijzigt u offline van grootte. Stop de repository's ervan, koppel de datastore los, wijzig de grootte en koppel de datastore opnieuw:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Wordt een wijziging van de grootte onderbroken, voer dan dezelfde opdracht opnieuw uit. Die maakt af wat nog openstond.

Een datastore op Ceph kan alleen groeien, en ze groeit terwijl ze gekoppeld is. Voer dit uit op de machine waaraan ze gekoppeld is:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

De datastore die `rdc machine setup` aanmaakt, staat niet in die lijst. Vergroot die terwijl ze in gebruik is, op de machine zelf:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Overnemen van een machine die er niet meer is | `rdc datastore attach <datastore> --to <machine> --force` |
| Van de machine loskoppelen | `rdc datastore detach <datastore>` |
| Een datastore forken | `rdc datastore fork <datastore> --tag <tag>` |
| Verwijderen | `rdc datastore delete <datastore>` |

Een datastore op Ceph hoort op elk moment bij één machine. `--force` sluit de oude machine buiten, en wanneer die terugkomt, laat ze de datastore met rust. Daarvoor is een actuele versie nodig op elke machine die de datastore gebruikt: werk elke machine bij met `rdc machine setup <machine>` en start die één keer opnieuw op. Een oudere versie weet niet van wie de datastore is en kan die een tweede keer aankoppelen, waardoor de gegevens worden vernietigd. Ze gebruikt ook één Ceph-verbinding voor al haar datastores, dus als ze van één wordt buitengesloten, stoppen de andere ook.

Wanneer er geen machine als eigenaar is genoteerd, kan een oudere versie de datastore als laatste hebben gebruikt, en wordt `--force` alleen geweigerd. Voeg `--old-machine-is-gone` alleen toe wanneer die machine uit blijft of haar oude versie nooit meer start. Een fork kan niet worden overgenomen van een machine die er niet meer is: maak een nieuwe fork van de bovenliggende datastore.

De Ceph-sleutel van elke machine heeft de rechten `mon 'profile rbd'` en `osd 'profile rbd pool=<pool>'` nodig. Met een beperktere sleutel blijft een datastore na een herstart losgekoppeld, en wordt `--force` geweigerd.

## Gerelateerd

- [Machine instellen](/nl/docs/setup) voor de start met drie opdrachten
- [Architectuur](/nl/docs/architecture) voor een vergelijking van de twee backends
- [Kubernetes](/nl/docs/kubernetes) voor clusters en persistente volumes
- [Repository's](/nl/docs/repositories) voor het aanmaken van repository's en het wijzigen van hun grootte
