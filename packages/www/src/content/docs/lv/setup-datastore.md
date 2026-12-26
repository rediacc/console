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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Papildu lokālās datu krātuves, tas ir, tādas, ko izdrukā `rdc datastore list`, lielumu maina, kamēr tā nedarbojas. Apturiet tās repozitorijus, atvienojiet to, mainiet lielumu un pievienojiet to atkal:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Ja lieluma maiņa tiek pārtraukta, izpildiet to pašu komandu vēlreiz. Tā pabeidz atlikušo.

Ceph datu krātuvi var tikai palielināt, un to palielina, kamēr tā ir pievienota. Izpildiet šo komandu ierīcē, kurai tā ir pievienota:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Datu krātuves, ko izveido `rdc machine setup`, šajā sarakstā nav. Palieliniet to lietošanas laikā, pašā ierīcē:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Pārņemt no ierīces, kuras vairs nav | `rdc datastore attach <datastore> --to <machine> --force` |
| Atvienot no tās ierīces | `rdc datastore detach <datastore>` |
| Atzarot datu krātuvi | `rdc datastore fork <datastore> --tag <tag>` |
| Dzēst | `rdc datastore delete <datastore>` |

Ceph datu krātuve vienlaikus pieder vienai ierīcei. `--force` atslēdz veco ierīci no piekļuves, un, kad tā atgriežas, tā datu krātuvi vairs neaiztiek. Tam vajadzīga aktuāla versija katrā ierīcē, kas izmanto datu krātuvi: atjauniniet katru ar `rdc machine setup <machine>` un vienu reizi pārstartējiet. Vecāka versija nezina, kam datu krātuve pieder, un var to pievienot otrreiz, un tas iznīcina datus. Tā arī izmanto vienu Ceph savienojumu visām savām datu krātuvēm, tāpēc, ja to atslēdz no vienas, apstājas arī pārējās.

Ja neviena ierīce nav pierakstīta kā īpašnieks, iespējams, datu krātuvi pēdējā lietoja vecāka versija, un `--force` vienu pašu noraida. Pievienojiet `--old-machine-is-gone` tikai tad, ja šī ierīce paliek izslēgta vai vairs nekad nepalaiž savu veco versiju. Atzarojumu nevar pārņemt no ierīces, kuras vairs nav: izveidojiet jaunu tā sākotnējā repozitorija atzarojumu.

Katras ierīces Ceph atslēgai vajadzīgas tiesības `mon 'profile rbd'` un `osd 'profile rbd pool=<pool>'`. Ar šaurāku atslēgu datu krātuve pēc pārstartēšanas paliek atvienota, un `--force` noraida.

## Saistītās lapas

- [Ierīces iestatīšana](/lv/docs/setup): sākums ar trim komandām
- [Arhitektūra](/lv/docs/architecture): abu aizmugursistēmu salīdzinājums
- [Kubernetes](/lv/docs/kubernetes): klasteri un pastāvīgie sējumi
- [Repozitoriji](/lv/docs/repositories): repozitoriju izveide un lieluma maiņa
