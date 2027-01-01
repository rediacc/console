---
title: Ierobežojumi un kvotas
description: >-
  Uzziņa par ierobežojumiem, maksimālajām vērtībām un kvotām, kas attiecas uz Rediacc
  repozitorijiem, pakalpojumiem, tīklu un krātuvi.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: lv
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Ierobežojumi un kvotas

Šajā lapā ir apkopoti ierobežojumi, kas ietekmē izvietošanu. Trīs ir stingri un no aparatūras nav atkarīgi: 61 pakalpojums vienā repozitorijā, vismaz Linux 6.1 kodols un Let's Encrypt sertifikātu skaita ierobežojums vienam domēnam. Pārējie ir elastīgi un ir atkarīgi no ierīces jaudas. No plāna atkarīgie skaitļi (repozitorija izmērs, lietotāji, repozitoriji, mitinātā rezerves kopiju krātuve) ir [cenu lapā](/lv/pricing).

## Pakalpojumi vienā repozitorijā

Repozitorijā vienlaikus var darboties līdz **61 pakalpojumam**. Katrs pakalpojums saņem savu privāto IP adresi, un repozitorija adrešu blokā ir 61 vieta. Ierobežojuma sasniegšana parasti liecina par arhitektūras problēmu: pārceliet blakuskonteinerus un uzraudzības aģentus uz atsevišķu repozitoriju vai samaziniet neatkarīgo procesu skaitu.

## Repozitoriji un atzarojumi

Stingra ierobežojuma repozitoriju skaitam vienā ierīcē nav. To nosaka disks, RAM un CPU:

| Resurss | Ietekme |
|---|---|
| Disks | Katrs repozitorijs ir šifrēts un glabājas datu krātuves pūlā, un visiem repozitorijiem tajā jāietilpst |
| RAM | Katrs strādājošais repozitorijs palaiž savu Docker dēmonu un konteinerus |
| CPU | Vienlaicīga palaišana, rezerves kopēšana un atzarošana rada īslaicīgu slodzi |

Ierīcēs ar 32 GB RAM un 500 GB krātuvi parasti darbojas 100 vai vairāk repozitoriju. Arī atzarojumiem nav ierobežojuma. Atzarojums koplieto nemainītos datus ar avotu, tam ir savas adreses un Docker dēmons, un disku tas aizņem tikai ar datiem, kas ierakstīti pēc izveides.

## Datu krātuve un repozitorija izmērs

Datu krātuve ir nemainīga lieluma pūls, ko izveido ierīces iestatīšanas laikā. Pats tas nekad nepalielinās.

- Ieteicamais minimums ir 50 GB, maksimums ir diska lielums.
- [Palieliniet pūlu](/lv/docs/setup-datastore#grow-a-datastore) manuāli. Ierīces iestatīšanā izveidoto palielina lietošanas laikā, papildu lokālo tad, kad tas nedarbojas.
- Pūlam vajadzīgs **Linux kodols 6.1 vai jaunāks**.

Katram repozitorijam izveides brīdī tiek noteikts maksimālais lielums, pēc noklusējuma 10 GB. Mainiet to ar roku, izmantojot `rdc repo resize`, vai iestatiet [automātiskā lieluma politiku](/lv/docs/repositories-storage#automatic-size-policy), lai ierīce to palielinātu darbības laikā līdz skaidri noteiktai augšējai robežai. Automātiski aug tikai repozitoriji, pūls nekad. Repozitorijs aizņem tikai to, kas ierakstīts, un [`repo trim`](/lv/docs/repositories-storage#reclaim-space-with-trim) atdod atbrīvoto vietu pūlam. Kvotu summa var pārsniegt pūlu, tāpēc sekojiet [krātuves stāvokļa pārskatam](/lv/docs/monitoring#storage-health).

## CLI

| Ierobežojums | Vērtība |
|---|---|
| Vienlaicīgas `rdc` komandas vienā ierīcē | Neierobežoti, katra atver savu SSH savienojumu |
| Vienlaicīga repozitoriju palaišana (`repo up --all`) | Pēc noklusējuma 3, maina ar `--concurrency` |
| `rdc` sesijas ilgums | Bez noildzes |

## Saistītās lapas

- [Porti, maršruti un sertifikāti](/lv/docs/limits-networking)
- [Rezerves kopiju ierobežojumi un kvota](/lv/docs/limits-backups)
- [Atbalstītās sistēmas un kontrolpunktu ierobežojumi](/lv/docs/limits-platform)
- [Prasības](/lv/docs/requirements)
