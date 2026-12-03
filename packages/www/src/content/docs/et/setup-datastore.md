---
title: "Andmehoidlad"
description: "Määra suurus, kasvata ja vali taustaprogramm salvestuskogumile, mis hoiab krüptitud hoidlaid."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: et
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Andmehoidlad

Andmehoidla on masina salvestuskogum, mis hoiab hoidla tõmmiseid. `rdc machine setup` loob vaikimisi kohaliku andmehoidla: failipõhise BTRFS-failisüsteemi serveri enda kettal. See taustaprogramm sobib peaaegu igale ühe masina juurutusele ega vaja midagi peale serveri.

## Andmehoidla suuruse määramine

`--datastore-size` käsul `rdc machine setup` võtab protsendi saadaolevast kettast (`95%`, vaikimisi) või absoluutse suuruse, näiteks `50G` või `1T`. Hoidlate suurus määratakse eraldi käsu `repo create` ajal ja need saavad töötades kasvada, seega pole üleeraldamine vajalik.

Kontrolli masina vaba ruumi:

```bash
rdc machine status server-1 --system
```

## Andmehoidla kasvatamine

Muuda suurust võrgus, nimetades andmehoidla, mille prindib `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Andmehoidla sees olevaid hoidlaköiteid kasvatatakse eraldi käsuga `rdc repo expand` (töötav) või `rdc repo resize` (peatatud).

## Cephi kasutamine jagatud salvestuseks

Jagatud või horisontaalselt skaleeruva salvestuse jaoks loo andmehoidla selle asemel välisele Cephi klastrile. Andmehoidla asub RBD-tõmmisel, mille peal on BTRFS, ja hargnemised kasutavad BTRFS-i reflinkide asemel RBD kirjutamisel kopeerivaid kloone.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Valik | Kirjeldus |
|--------|-------------|
| `--backend <type>` | `local` (failipõhine, jääb masinasse) või `rbd` (Ceph, masinate vahel liigutatav) |
| `--pool <name>` | Cephi kogum, vaikimisi `rbd` |
| `--image <name>` | RBD-tõmmise nimi, vaikimisi andmehoidla nimi |
| `--cluster <name>` | Seo andmehoidla Kubernetese klastriga; see hoiab siis ainult Kubernetese hoidlaid |

Konfiguratsioon salvestab ainult kogumi ja tõmmise nimed. Cephi võtmehoidlad jäävad masinatesse.

## Hoidla loomine nimega andmehoidlas

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Andmehoidla liigutamine või kasutusest kõrvaldamine

| Ülesanne | Käsk |
|------|---------|
| Näita olekut | `rdc datastore status <datastore>` |
| Kinnita teise masina külge | `rdc datastore attach <datastore> --to <machine>` |
| Eralda masinast | `rdc datastore detach <datastore>` |
| Hargne andmehoidla | `rdc datastore fork <datastore> --tag <tag>` |
| Kustuta | `rdc datastore delete <datastore>` |

## Seotud

- [Masina ülesseadmine](/et/docs/setup) kolme käsu alguse jaoks
- [Arhitektuur](/et/docs/architecture) kahe taustaprogrammi võrdluse jaoks
- [Kubernetes](/et/docs/kubernetes) klastrite ja püsiköidete jaoks
- [Repositooriumid](/et/docs/repositories) hoidlate loomiseks ja suuruse muutmiseks
