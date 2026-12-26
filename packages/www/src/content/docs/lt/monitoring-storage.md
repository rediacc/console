---
title: "Stebėjimas: duomenų saugyklos būklė ir patikra"
description: "Skaitykite duomenų saugyklos būklės ataskaitą apie kvotą, bendrą bei atlaisvinamą vietą ir tikrinkite kassavaitinę duomenų talpyklos vientisumo patikrą."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: lt
sourceHash: "11b9b44331887555"
---

# Stebėjimas: duomenų saugyklos būklė ir patikra

Saugykla diske užima vietos tik tiek, kiek turi duomenų, o atšakos nepakeistais duomenimis dalijasi su pirmine saugykla. Duomenų saugyklos būklės ataskaita rodo, kiek telkinio vietos iš tikrųjų užima kiekviena saugykla, o kassavaitinė patikra aptinka nepastebimą duomenų sugadinimą.

## Duomenų saugyklos būklės ataskaita

```bash
rdc machine status server-1 --storage-health
```

| Stulpelis | Reikšmė |
|---|---|
| Quota | Didžiausias dydis, iki kurio saugykla gali augti |
| Allocated | Kiek telkinio saugykla užima dabar |
| Unique | Tik šiai saugyklai priklausantys duomenys |
| Shared | Duomenys, kuriais dalijamasi su atšakomis ir kitomis susijusiomis saugyklomis |
| Reclaimable | Priskirta, bet nebenaudojama vieta; [`rdc repo trim`](/lt/docs/repositories-storage#reclaim-space-with-trim) ją grąžina. `-`, kai saugykla atjungta |
| Discards | Ar saugyklos viduje atlaisvinta vieta grįžta į telkinį |
| Divergence | Kokia saugyklos dalis priklauso tik jai |
| Frag | Fragmentacijos įvertis; informacinis |

Kvota ir priskirta vieta skiriasi sąmoningai. Saugykla su 20 GB kvota, kurioje yra 6 GB duomenų, telkinyje užima apie 6 GB, todėl bendra kvotų suma gali viršyti telkinio dydį.

Po lentele telkinio suvestinė rodo užpildymo lygį ir kiek vietos užlaiko atsarginių kopijų momentinės kopijos. Kol daroma atsarginė kopija, jos momentinė kopija tebenurodo bendrus duomenis, todėl trynimai ir trim atlaisvina mažiau vietos, kol ciklas nesibaigia. Pasenusios nutrauktų atsarginių kopijų momentinės kopijos pašalinamos automatiškai arba su `rdc machine prune`. Antra suvestinė rodo virtualų dydį, unikalius duomenis, bendrus duomenis ir efektyvumą. Kai yra daug vienos saugyklos atšakų, apie 100 % efektyvumas yra įprastas.

Nuskaitymas trunka nuo 5 iki 15 sekundžių.

### Apie fragmentaciją

Stulpelyje Frag reikšmės būna didelės esant duomenų bazių ir konteinerių darbo krūviams, bet jos neparodo skaitymo greičio SSD diskuose. Defragmentavimo komandos sąmoningai nėra: defragmentavus atšakos ir momentinės kopijos nebesidalytų duomenimis, o telkinys galėtų užimti daugiau vietos.

## Kassavaitinė patikra

Kiekvienas įrenginys kartą per savaitę tikrina savo duomenų talpyklos vientisumą: sekmadienį 02:00 įrenginio laiku su atsitiktiniu iki valandos vėlavimu, žemiausiu I/O prioritetu. SSD diske tikėkitės maždaug 8 minučių kiekvienam 100 GB. Tvarkaraštis nustatomas automatiškai įdiegiant ar atnaujinant Rediacc agentą.

Paskutinis rezultatas rodomas kaip `scrub_status` komandoje `rdc machine status server-1 --system --output json`.

| Būsena | Reikšmė |
|---|---|
| `ok` | Per paskutinę patikrą klaidų nerasta |
| `never_run` | Patikra suplanuota, bet dar nevykdyta |
| `overdue` | Paskutinė patikra buvo daugiau nei prieš 14 dienų |
| `errors_found` | Nesutampa kontrolinės sumos; žr. `total_errors` ir `uncorrectable` |
| `failed` | Patikra baigėsi klaida |

Nepataisomų blokų sutaisyti neįmanoma, nes vieno disko duomenų talpykla neturi antros kopijos. Atkurkite paveiktą saugyklą iš naujausios atsarginės kopijos ([Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)).

### Patikros paleidimas dabar

Po elektros tiekimo sutrikimo ar duomenų perkėlimo į kitą diską:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Komanda baigiasi, kai patikra (scrub) baigta, ir rezultato neišveda. Rezultatą rasite lauke `scrub_status`.

## Susiję puslapiai

- [Stebėjimas](/lt/docs/monitoring)
- [Saugyklos](/lt/docs/repositories)
- [Ribos ir kvotos](/lt/docs/limits)
