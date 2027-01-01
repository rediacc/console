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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Andmehoidlad

Andmehoidla on masina salvestuskogum, mis hoiab selle krüptitud hoidlaid. `rdc machine setup` loob vaikimisi kohaliku andmehoidla serveri enda kettale. See taustaprogramm sobib peaaegu igale ühe masina juurutusele ega vaja midagi peale serveri.

## Andmehoidla suuruse määramine

`--datastore-size` käsul `rdc machine setup` võtab protsendi saadaolevast kettast (`95%`, vaikimisi) või absoluutse suuruse, näiteks `50G` või `1T`. Hoidlate suurus määratakse eraldi käsu `repo create` ajal ja need saavad töötades kasvada, seega pole üleeraldamine vajalik.

Kontrolli masina vaba ruumi:

```bash
rdc machine status server-1 --system
```

## Andmehoidla kasvatamine

Kohaliku lisaandmehoidla, ehk sellise, mille prindib `rdc datastore list`, suurust muudetakse siis, kui see pole kasutusel. Peata selle hoidlad, eralda andmehoidla, muuda suurust ja kinnita see uuesti:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Kui suuruse muutmine katkeb, käivita sama käsk uuesti. See viib pooleli jäänu lõpule.

Cephil asuv andmehoidla saab ainult kasvada ja kasvab siis, kui see on kinnitatud. Käivita see masinas, mis seda hoiab:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Andmehoidlat, mille loob `rdc machine setup`, selles loendis ei ole. Laienda seda kasutuse ajal masinas endas:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Andmehoidla sees olevaid hoidlaköiteid kasvatatakse eraldi käsuga `rdc repo expand` (töötav) või `rdc repo resize` (peatatud).

## Cephi kasutamine jagatud salvestuseks

Jagatud või horisontaalselt skaleeruva salvestuse jaoks loo andmehoidla selle asemel välisele Cephi klastrile. Andmehoidla asub Cephi plokktõmmisel (RBD), seda saab masinate vahel liigutada ja hargnemised on sellel sama kiired kui kohalikus andmehoidlas.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Valik | Kirjeldus |
|--------|-------------|
| `--backend <type>` | `local` (masina enda kettal, jääb masinasse) või `rbd` (Ceph, masinate vahel liigutatav) |
| `--pool <name>` | Cephi kogum, vaikimisi `rbd` |
| `--image <name>` | RBD-tõmmise nimi, vaikimisi andmehoidla nimi |
| `--cluster <name>` | Seo andmehoidla Kubernetese klastriga; see hoiab siis ainult Kubernetese hoidlaid |

Konfiguratsioon salvestab ainult kogumi ja tõmmise nimed. Cephi võtmehoidlad jäävad masinatesse.

## Hoidla loomine nimega andmehoidlas

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Andmehoidla liigutamine või kasutusest kõrvaldamine

| Ülesanne | Käsk |
|------|---------|
| Näita olekut | `rdc datastore status <datastore>` |
| Kinnita teise masina külge | `rdc datastore attach <datastore> --to <machine>` |
| Võta üle masinalt, mida enam pole | `rdc datastore attach <datastore> --to <machine> --force` |
| Eralda masinast | `rdc datastore detach <datastore>` |
| Hargne andmehoidla | `rdc datastore fork <datastore> --tag <tag>` |
| Kustuta | `rdc datastore delete <datastore>` |

Cephil asuv andmehoidla kuulub korraga ühele masinale. `--force` sulgeb vana masina välja ja naastes jätab see andmehoidla rahule. Selleks peab igas andmehoidlat kasutavas masinas olema ajakohane versioon: uuenda igaüht käsuga `rdc machine setup <machine>` ja taaskäivita see üks kord. Vanem versioon ei tea, kellele andmehoidla kuulub, ja võib selle teist korda haakida, mis hävitab andmed. Samuti kasutab see kõigi oma andmehoidlate jaoks üht Cephi ühendust, nii et ühest väljasulgemine peatab ka teised.

Kui ühtegi masinat pole omanikuna kirja pandud, võis andmehoidlat viimati kasutada vanem versioon, ja `--force` üksi lükatakse tagasi. Lisa `--old-machine-is-gone` ainult siis, kui see masin jääb välja lülitatuks või ei käivita oma vana versiooni enam kunagi. Hargnemist ei saa üle võtta masinalt, mida enam pole: tee selle lähteandmehoidlast uus hargnemine.

Iga masina Cephi võti vajab õigusi (caps) `mon 'profile rbd'` ja `osd 'profile rbd pool=<pool>'`. Kitsama võtmega jääb andmehoidla pärast taaskäivitust eraldatuks ja `--force` lükatakse tagasi.

## Seotud

- [Masina ülesseadmine](/et/docs/setup) kolme käsu alguse jaoks
- [Arhitektuur](/et/docs/architecture) kahe taustaprogrammi võrdluse jaoks
- [Kubernetes](/et/docs/kubernetes) klastrite ja püsiköidete jaoks
- [Repositooriumid](/et/docs/repositories) hoidlate loomiseks ja suuruse muutmiseks
