---
title: Salvestus ja krüptimine
description: Kuidas hoidlaid LUKS-iga krüptitakse, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: et
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Salvestus ja krüptimine

Hoidlad on LUKS-iga krüptitud kettatõmmised, mida hoitakse masinapõhises andmehoidlas. See leht katab krüptimismudeli, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad. Üldise disaini kohta vaata [Arhitektuur](/et/docs/architecture).

## LUKS-krüptimine

Hoidlaid hoitakse serveri andmehoidlas (vaikimisi `/mnt/rediacc`). Iga hoidla:

1. Omab juhuslikult genereeritud krüptimise salafraasi, mida nimetatakse mandaadiks.
2. On üks tõmmisefail, `{datastore}/repos/{guid}.img`.
3. Avatakse ligipääsul käsuga `cryptsetup`.

Mandaat salvestatakse CLI seadistusse ja **mitte kunagi** serverisse, nii et ilma selleta ei saa andmeid lugeda. Kui automaatkäivitus on lubatud, jääb serverisse teisene võtmefail, et hoidla haakuks alglaadimisel.

## Salvestuse taustaprogrammid

Taustaprogramm valitakse üks kord, käsu `datastore init` ajal.

| Taustaprogramm | Kus baidid asuvad | Kuidas hargnemine töötab |
|---|---|---|
| **Kohalik** (vaikimisi) | Silmuspõhine BTRFS-failisüsteem masina kettal, sees LUKS-tõmmised | Üks `cp --reflink=always` |
| **Ceph RBD** | Välise Cephi klastri RBD-tõmmis, peal tavaline BTRFS | RBD hetktõmmis, kaitsmine ja kloonimine |

Mõlemad taustaprogrammid pakuvad sama hoidlamudelit, nii et `repo` käsud, varukoopiad ja hargnemised käituvad identselt. Cephiga ei kasutata LUKS-i andmehoidla kihis ning rentnikupõhise eraldatuse annavad RADOS-i nimeruumid. Kummagi taustaprogrammi lähtestamise kohta vaata [Masina ülesseadmine](/et/docs/setup) ja andmehoidla käskude kohta [Serveri viide](/et/docs/server-reference).

## Kubernetese hoidlad

Masin võib majutada ka **klastreid**. Klaster on konteiner ja Kubernetese hoidla on selle sees olev nimeruum.

- Iga sõlme klastri olek asub kirjutamisel kopeerivas tõmmisefailis, nii et klaster hargneb ja migreerub tõmmiste kogumina.
- Kubernetese hoidla on nimeruum `<repo>` pluss selle köited. Püsiköited on eraldi kirjutamisel kopeerivad üksused, mis hoiab hoidlapõhised hargnemised sõltumatud.
- `KUBECONFIG` süstitakse samamoodi nagu `DOCKER_HOST` Dockeri hoidlate puhul.

`rdc cluster fork` kloonib terve klastri koos andmetega ja `rdc cluster migrate` viib selle lühikese ümberlülitusega teise masinasse või andmekeskusesse. Mudeli, käskude ja mõõdetud ümberlülitusaegade kohta vaata [Kubernetes](/et/docs/kubernetes).

## Seotud

- [Arhitektuur](/et/docs/architecture)
- [Masina ülesseadmine](/et/docs/setup)
- [Kubernetes](/et/docs/kubernetes)
