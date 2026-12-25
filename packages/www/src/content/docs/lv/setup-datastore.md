---
title: "Datu krātuves"
description: "Nosakiet lielumu, palieliniet un izvēlieties aizmugursistēmu krātuves pūlam, kurā glabājas šifrētie repozitoriji."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: lv
sourceHash: "8b5c69a747065ee2"
---

# Datu krātuves

Datu krātuve ir ierīces krātuves pūls, kurā glabājas tās šifrētie repozitoriji. `rdc machine setup` pēc noklusējuma izveido lokālu datu krātuvi servera paša diskā. Šī aizmugursistēma der gandrīz visiem vienas ierīces izvietojumiem, un tai nevajag neko vairāk par serveri.

## Datu krātuves lielums

`--datastore-size` komandā `rdc machine setup` pieņem procentus no pieejamā diska (`95%`, noklusējums) vai absolūtu lielumu, piemēram, `50G` vai `1T`. Repozitoriju izmēru nosaka atsevišķi `repo create` brīdī, un tos var palielināt darbības laikā, tāpēc lielāka rezerve nav vajadzīga.

Brīvās vietas pārbaude ierīcē:

```bash
rdc machine status server-1 --system
```

## Datu krātuves palielināšana

Mainiet lielumu darbības laikā, norādot datu krātuvi, ko izdrukā `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Repozitoriju sējumus datu krātuvē palielina atsevišķi ar `rdc repo expand` (palaistus) vai `rdc repo resize` (apturētus).

## Ceph koplietojamai krātuvei

Koplietojamai vai horizontāli mērogojamai krātuvei izveidojiet datu krātuvi ārējā Ceph klasterī. Tad datu krātuve atrodas Ceph bloku attēlā (RBD), to var pārvietot starp ierīcēm, un atzarojumi tajā ir tikpat ātri kā lokālā datu krātuvē.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opcija | Apraksts |
|--------|-------------|
| `--backend <type>` | `local` (ierīces paša diskā, paliek ierīcē) vai `rbd` (Ceph, pārvietojama starp ierīcēm) |
| `--pool <name>` | Ceph pūls, pēc noklusējuma `rbd` |
| `--image <name>` | RBD attēla nosaukums, pēc noklusējuma datu krātuves nosaukums |
| `--cluster <name>` | Piesaistīt datu krātuvi Kubernetes klasterim; tad tajā glabājas tikai Kubernetes repozitoriji |

Konfigurācija glabā tikai pūla un attēla nosaukumus. Ceph atslēgu saišķi paliek ierīcēs.

## Repozitorija izveide nosauktā datu krātuvē

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Datu krātuves pārvietošana vai lietošanas izbeigšana

| Uzdevums | Komanda |
|------|---------|
| Parādīt stāvokli | `rdc datastore status <datastore>` |
| Pievienot citai ierīcei | `rdc datastore attach <datastore> --to <machine>` |
| Atvienot no tās ierīces | `rdc datastore detach <datastore>` |
| Atzarot datu krātuvi | `rdc datastore fork <datastore> --tag <tag>` |
| Dzēst | `rdc datastore delete <datastore>` |

## Saistītās lapas

- [Ierīces iestatīšana](/lv/docs/setup): sākums ar trim komandām
- [Arhitektūra](/lv/docs/architecture): abu aizmugursistēmu salīdzinājums
- [Kubernetes](/lv/docs/kubernetes): klasteri un pastāvīgie sējumi
- [Repozitoriji](/lv/docs/repositories): repozitoriju izveide un lieluma maiņa
