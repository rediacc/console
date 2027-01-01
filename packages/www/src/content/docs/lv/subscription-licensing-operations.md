---
title: "Kas vajadzīgs katrai darbībai"
description: "Kurām repozitorija darbībām vajadzīga derīga licence, kas turpina darboties pēc abonementa beigām un kā novērst licencēšanas kļūmes."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: lv
sourceHash: "2aae94fb62c6febe"
---

# Kas vajadzīgs katrai darbībai

Repozitorija licence piesaista vienu repozitoriju vienai ierīcei un vienam abonementam. Darbības tiek pārbaudītas vienā no četriem līmeņiem, un līmenis nosaka, ko aptur beigusies licence vai izbeidzies abonements.

| Līmenis | Darbības | Vai pārbauda derīguma termiņu |
|---|---|---|
| Izveide | `repo create`, `repo fork`, `repo commit` | Jā, un vispirms tiek izsniegta licence |
| Pilns | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, plānotās rezerves kopijas | Jā |
| Darbināšana | `repo up`, `repo up --all`, `repo exec`, automātiskā palaišana pēc pārstartēšanas | Nē |
| Nav | `repo down`, `repo delete`, sarakstu un tikai lasīšanas komandas | Licence nav vajadzīga |

Paraksti, piesaiste ierīcei un piesaiste repozitorijam tiek pārbaudīti visos līmeņos. Darbināšanai ir atviegloti tikai laika logi, tāpēc beigusies licence nekad nevar liegt repozitorijam darboties vai apstāties.

Ierīcē, kas pārsniedz plāna ierobežojumu, jaunu darbu sākt nevar, bet jau palaistais turpina darboties. Skatiet [Ierīces un klasteri](/lv/docs/subscription-licensing-slots).

## Pēc abonementa beigām

Strādājošie repozitoriji turpina darboties. Uz visu pārējo attiecas divi noteikumi:

- **Darbības, kurām vajadzīgs kontu serveris,** apstājas uzreiz, jo serveris atsakās parakstīt: `create`, `fork` un jebkura atsvaidzināšana vai pagarināšana.
- **Darbības, kurām pietiek ar derīgu instalētu licenci,** turpinās, līdz tās derīgums pilnībā beidzas: `resize`, `expand` un rezerves kopiju pārsūtīšana. Repozitorija licences derīgums pilnībā beidzas 60 dienas pēc abonementa beigu datuma. Atzarojuma licence ir derīga ne ilgāk par 7 dienām, tāpēc ierīces ar daudziem atzarojumiem paļaujas uz [pašpagarināšanu](/lv/docs/subscription-licensing-renewal).

Tādēļ izbeidzies abonements nekavējoties aptur jaunu repozitoriju veidošanu, bet esošo repozitoriju palielināšanu pēc 60 dienām.

## Bezsaistes ierīces

Licences pārbauda ierīcē, tāpēc komandu izpildei savienojums ar kontu serveri nav vajadzīgs. Paraksta pārbaudi nevar izslēgt. Beigusies licence jānomaina pirms `resize` vai `expand`, vai nu no darbstacijas, vai arī ierīcei pašai to pagarinot.

## VM pārcelšana

Ierīces ID veidojas no aparatūras identifikatoriem un mainās, kad pakalpojumu sniedzējs migrē VM. Licenci pieņem 40 dienas no tās izsniegšanas dienas, arī tad, ja ierīces ID vairs nesakrīt. Atsvaidzināšana šajā laikā to piesaista jaunajam ID. Plānā, ko bez maksas nodrošina organizācijai, kura nekad nav maksājusi, šis labvēlības periods ir 72 stundas. Šajā laikā repozitoriji turpina darboties bez nevienas manuālas darbības, un pēc atsvaidzināšanas pārceltā ierīce [ierīču skaitā](/lv/docs/subscription-licensing-slots) tiek skaitīta kā tā pati ierīce. Pārbaudiet ar `rdc machine status <machine> --system --licenses`.

## Atkopšanās no kļūmēm

| Rezultāts | Kas notiek |
|---|---|
| `missing` | `rdc` vajadzības gadījumā autorizējas, atsvaidzina licences un vienu reizi mēģina vēlreiz. Tas ir normāli, pirmo reizi lietojot tikko atzarotā datu krātuvē |
| `expired` | `rdc` atsvaidzina licences un vienu reizi mēģina vēlreiz |
| `machine_mismatch` | Neizdodas; izsniedziet no jauna no pašreizējās ierīces |
| `repository_mismatch` | Neizdodas; atsvaidziniet licences ar `rdc plan refresh` |
| `identity_mismatch` | Neizdodas; repozitorijs neatbilst instalētajai licencei, piemēram, fails ir nokopēts no citas datu krātuves |
| `invalid_signature`, `sequence_regression` | Neizdodas kā integritātes problēma |
| `cert_expired` | Neizdodas visas līmeņu Izveide un Pilns darbības, bet `repo up` un automātiskā palaišana turpina darboties. Pagariniet deleģēšanas sertifikātu |
| `cert_invalid` | Neizdodas; novērsiet pārkāpto ierobežojumu un tad izsniedziet sertifikātu no jauna |

Neizdevušies gadījumi nepatērē konta atsvaidzināšanas vai izsniegšanas izsaukumus.

## Saistītās lapas

- [Abonements un licencēšana](/lv/docs/subscription-licensing)
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Repozitoriji](/lv/docs/repositories)
