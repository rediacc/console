---
title: "Rezerves kopiju momentuzņēmumi"
description: "Kā darbojas momentuzņēmumi gabalu (chunk) krātuvē, cik tie aizņem no kvotas un ko tie nesola."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: lv
sourceHash: "0d7c86a79b40bf93"
---

# Rezerves kopiju momentuzņēmumi

Momentuzņēmums ir pilnīga, šifrēta repozitorija kopija noteiktā brīdī. Dati, kas rezerves kopiju krātuvē jau ir, netiek augšupielādēti otrreiz. No tā izriet tālāk minētās īpašības.

## Īpašības

- **Vietu aizņem tikai izmaiņas.** Pirmajā izpildē tiek augšupielādēti visi ierakstītie dati. Vēlākās izpildēs tiek augšupielādēti tikai mainītie dati, kuru krātuvē vēl nav.
- **Vienādi dati tiek glabāti vienreiz.** Momentuzņēmumiem nemainītie dati ir kopīgi, tāpat kā repozitorijam un tā [atzarojumiem](/lv/docs/tutorial-forking).
- **Atjaunošana ar laiku nekļūst lēnāka.** Katru momentuzņēmumu atjauno tieši, neizejot cauri inkrementu ķēdei. Vieta, kurā nekad nekas nav rakstīts, paliek tukša, tāpēc atjaunošana aizņem tikai tik daudz diska, cik vajag datiem.
- **Katrs momentuzņēmums ir patstāvīgs.** Nav jāglabā pilna rezerves kopija, un neviens bojāts inkrements nepadara vēlākos nederīgus.
- **Pārbaude salīdzina katru saglabāto gabalu ar tā kontrolsummu.** Skatiet [Pārbaude un labošana](/lv/docs/backup-restore-verify).
- **Pārtraukta izpilde turpinās no tās pašas vietas.** Jau augšupielādētie dati netiek sūtīti vēlreiz.

## Komandas

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opcija | Ko dara |
|--------|--------|
| `--dry-run` | Tikai plāno. Arī tad vajadzīga licence un kontu serveris |
| `--cold` | Aptur konteinerus iesaldēšanas laikā. Skatiet [Aukstie momentuzņēmumi](/lv/docs/backup-restore-cold). Nevar apvienot ar `--dry-run` |
| `--reseed` | Neuzticas lokālajam enkuram un augšupielādē visu no jauna. Apjomu vēlreiz ieskaita kvotā |
| `--accept-identity-change` | Pieņem attēlu par jauno atskaites stāvokli pēc tam, kad mainījusies repozitorija šifrēšanas identitāte vai repozitorijs kļuvis mazāks. Ieplānotā izpildē to nekad nelieto |
| `--bwlimit <rate>` | Augšupielādes ātruma ierobežojums, pēc noklusējuma neierobežots |
| `--read-bwlimit <rate>` | Attēla lasīšanas ātruma ierobežojums no diska (noklusējums `50M`, `0` = neierobežots) |
| `--parallelism <n>` | Vienlaikus augšupielādējamo gabalu skaits (noklusējums 4) |
| `--hash-parallelism <n>` | Jaucējvērtību aprēķina procesu skaits (noklusējums 1, `0` = viens uz CPU, līdz 16) |
| `--cpu-limit <percent>` | CPU noslodzes griesti, 1-100 (noklusējums 50) |

## Izmaksas

Kvotā skaita fiziski unikālos saglabātos baitus pēc dublikātu novēršanas, tāpēc trīsdesmit lēni mainīga repozitorija momentuzņēmumi aizņem gandrīz tikpat, cik viens. `rdc backup usage` rāda, cik no kvotas aizņem saglabātie baiti. Plānu apjomi ir [cenu lapā](/lv/pricing). Ierīcei ar Free licenci nav mitinātu rezerves kopiju, un rezerves kopiju komandas to noraida ar ziņojumu par pāreju uz augstāku plānu.

## Ko momentuzņēmums nesola

- **Katrs repozitorijs atsevišķi.** Divu savstarpēji atkarīgu repozitoriju momentuzņēmumi nav savstarpēji saskaņoti.
- **Nav nepārtraukta replikācija.** Pēc pēdējā momentuzņēmuma ierakstītais var pazust.
- **Nav sertificēta WORM krātuve.** Šūnas tiek rakstītas tikai kā jaunas, ierīces atļauja neļauj dzēst, un dzēšana notiek servera pusē saskaņā ar glabāšanas noteikumiem. Tas neļauj kompromitētai ierīcei iznīcināt savas rezerves kopijas, taču tā nav atbilstības sertifikācija.

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention)
