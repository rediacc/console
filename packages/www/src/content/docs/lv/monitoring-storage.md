---
title: "Uzraudzība: krātuves stāvoklis un integritātes pārbaude"
description: "Lasiet krātuves stāvokļa pārskatu par kvotu, koplietoto un atgūstamo vietu un sekojiet iknedēļas datu krātuves integritātes pārbaudei."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: lv
sourceHash: "11b9b44331887555"
---

# Uzraudzība: krātuves stāvoklis un integritātes pārbaude

Repozitorijs aizņem diskā tikai tik vietas, cik tajā ir datu, un atzarojumi koplieto nemainītos datus ar sākotnējo repozitoriju. Krātuves stāvokļa pārskats rāda, cik katrs repozitorijs patiesībā aizņem pūlā, un iknedēļas integritātes pārbaude (scrub) atklāj klusu datu bojājumu.

## Krātuves stāvokļa pārskats

```bash
rdc machine status server-1 --storage-health
```

| Kolonna | Nozīme |
|---|---|
| Quota | Lielākais izmērs, līdz kuram repozitorijs var augt |
| Allocated | Cik repozitorijs pašlaik aizņem pūlā |
| Unique | Dati, kas pieder tikai šim repozitorijam |
| Shared | Dati, ko koplieto ar atzarojumiem un citiem saistītiem repozitorijiem |
| Reclaimable | Piešķirta, bet vairs neizmantota vieta; [`rdc repo trim`](/lv/docs/repositories-storage#reclaim-space-with-trim) to atdod. `-`, ja nav piemontēts |
| Discards | Vai repozitorijā atbrīvotā vieta atgriežas pūlā |
| Divergence | Repozitorija daļa, kas ir tikai tam |
| Frag | Fragmentācijas vērtējums; informatīvs |

Kvota un piešķirtā vieta atšķiras apzināti. Repozitorijs ar 20 GB kvotu, kurā glabājas 6 GB, pūlā aizņem apmēram 6 GB, tāpēc kopējā kvota var pārsniegt pūla lielumu.

Zem tabulas pūla kopsavilkumā redzams aizpildījuma līmenis un cik vietas piesaista rezerves kopiju momentuzņēmumi. Kamēr notiek rezerves kopēšana, tās momentuzņēmums turpina atsaukties uz koplietotiem datiem, tāpēc dzēšana un trim atbrīvo mazāk vietas, līdz cikls beidzas. Novecojušus momentuzņēmumus no pārtrauktas rezerves kopēšanas noņem automātiski vai ar `rdc machine prune`. Otrs kopsavilkums rāda virtuālo lielumu, unikālos datus, koplietotos datus un efektivitāti. Efektivitāte tuvu 100 % ir normāla, ja vienam sākotnējam repozitorijam ir daudz atzarojumu.

Skenēšana aizņem no 5 līdz 15 sekundēm.

### Par fragmentāciju

Kolonna Frag datubāzu un konteineru slodzēs rāda augstas vērtības un neparedz lasīšanas ātrumu SSD diskos. Defragmentēšanas komandas apzināti nav: defragmentēšana izbeigtu datu koplietošanu starp atzarojumiem un momentuzņēmumiem un var palielināt pūla lietojumu.

## Iknedēļas integritātes pārbaude

Katra ierīce reizi nedēļā, svētdienā plkst. 02:00 pēc ierīces laika ar nejaušu aizkavi līdz stundai, veic savas datu krātuves integritātes pārbaudi ar dīkstāves I/O prioritāti. SSD diskā rēķinieties ar apmēram 8 minūtēm uz katriem 100 GB. Grafiks tiek iestatīts automātiski, instalējot vai atjauninot Rediacc aģentu.

Pēdējais rezultāts redzams kā `scrub_status` komandā `rdc machine status server-1 --system --output json`.

| Statuss | Nozīme |
|---|---|
| `ok` | Pēdējā pārbaude kļūdas neatrada |
| `never_run` | Pārbaude ir ieplānota, bet vēl nav notikusi |
| `overdue` | Pēdējā pārbaude bija pirms vairāk nekā 14 dienām |
| `errors_found` | Kontrolsummu nesakritības; skatiet `total_errors` un `uncorrectable` |
| `failed` | Pārbaude beidzās ar kļūdu |

Nelabojamus blokus salabot nevar, jo viena diska datu krātuvē nav otras kopijas. Atjaunojiet skarto repozitoriju no jaunākās rezerves kopijas ([Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)).

### Pārbaudes palaišana tūlīt

Pēc elektrības pārtraukuma vai diska migrācijas:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Komanda beidzas, kad integritātes pārbaude (scrub) ir pabeigta, un rezultātu neizvada. Rezultātu skatiet `scrub_status`.

## Saistītās lapas

- [Uzraudzība](/lv/docs/monitoring)
- [Repozitoriji](/lv/docs/repositories)
- [Ierobežojumi un kvotas](/lv/docs/limits)
