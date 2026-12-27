---
title: "Ierīces un klasteri"
description: "Cik ierīču aptver licence, kāpēc jauna ierīce pirmās 7 dienas ir bez maksas, kas notiek, pārsniedzot ierobežojumu, un kā skaita klasterus."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: lv
sourceHash: "fe45ab4fe73577b3"
---

# Ierīces un klasteri

Viena licence aptver līdz 5 ierīcēm, kas visas vienlaikus darbina klienta lietotnes. Jauna ierīce pirmās 7 dienas ir bez maksas, tāpēc īsam testam, pārcelšanai vai aizstāšanai ar citu ierīci papildu licence nav vajadzīga. Licenču skaits katrā plānā norādīts [cenu lapā](/lv/pricing).

## Kā skaita ierīci


- Ierīci skaita no astotās dienas pēc tās pirmās lietotnes licences, kamēr kādai lietotnei tajā ir licence, kuras pagarināšanas datums vēl nav pagājis.
- Vienlaikus var būt tik daudz jaunu ierīču, cik aptver plāns, un nekad vairāk par 100, ja vien pasūtījumā nav noteikts citādi. Jaunu darbu vēl vienā ierīcē atsaka, un nekas netiek izveidots. Klienta paša datu atjaunošana tajā tomēr darbojas; ja `rdc` ir vecāks, vispirms atjauniniet to.
- Ierīci atpazīst pēc tās aparatūras un sistēmas identitātes. Uz jaunu aparatūru pārcelta ierīce paliek tā pati ierīce, ja tās licenci atsvaidzina 40 dienu laikā kopš tās izsniegšanas vai 72 stundu laikā bezmaksas plānā, par kuru nekad nav maksāts. Pārinstalēta sistēma ir jauna ierīce.
- Ierīci, kas tikai glabā nosūtītu kopiju, kura nekad nav palaista, neskaita.

| Plāns | Aptvertās ierīces | Jaunas ierīces vienlaikus |
|---|---|---|
| Free konts | 2 | 2 |
| Professional, bez maksas tiem, kas atbilst prasībām | 3 (1, līdz apstiprināšana ir pabeigta) | 3 (1) |
| Professional | 5 uz licenci | tikpat daudz |
| Business | 5 uz licenci | tikpat daudz, ne vairāk kā 100 |
| Enterprise | 5 uz licenci vai pasūtījumā norādītais skaits | 100 vai pasūtījumā norādītais skaits |

## Ierīces noņemšana


Noņemiet ierīci, ko vairs neizmantojat, un tās vieta uzreiz atbrīvojas. Viss, kas tajā ir, turpina darboties: lietotnes, licenču pagarināšana, rezerves kopijas un klienta paša datu atjaunošana. Tikai jauns darbs tajā gaida 7 dienas. Ja pēc 7 dienām ierīce joprojām tiek lietota, tā atgriežas pati un atkal tiek skaitīta. Izslēgta ierīce paliek noņemta. Īpašnieks vai administrators var noņemt jebkuru ierīci un 24 stundu laikā šo noņemšanu atsaukt. Pirmajās 7 dienās ierīci tāpat var noņemt un noņemšanu atsaukt arī tas, kurš ierīci pievienoja.

## Ja ierobežojums pārsniegts


Ja ierīču ir vairāk, nekā aptver plāns, nekas, kas darbojas, neapstājas, un papildu maksas nav.

| Kad | Kas gaida | Kas turpinās |
|---|---|---|
| No dienas, kad ierīce sāk tikt skaitīta un plāns ir pilns | Jauns darbs papildu ierīcēs: izveide, kopēšana, pārcelšana uz tām, testa atjaunošana | Palaistās lietotnes, restartēšana, pagarināšana, rezerves kopijas |
| Pēc 30 dienām | Tas pats darbs visās ierīcēs | Tas pats, kā arī lietotnes pārcelšana uz plāna aptvertu ierīci |
| Klienta paša datu atjaunošana | Nekad negaida. Ja `rdc` ir vecāks, vispirms atjauniniet to | Darbojas visās ierīcēs, arī noņemtā |
| Atkal plāna robežās pēc ierīces noņemšanas vai licences pievienošanas | Nekas | Viss, uzreiz |

Papildu ierīces ir tās, kas pievienotas pēdējās, ja vien īpašnieks vai administrators neizvēlas citas. Īpašnieks saņem e-pastu jaunas ierīces, kas būs virs ierobežojuma, 5. dienā, plāna pārsniegšanas dienā, kā arī 7 un 23 dienas vēlāk. Pēdējās trīs vēstulēs nosauktas papildu ierīces un diena, no kuras jauns darbs gaida visās ierīcēs. Šis periods sākas ar e-pastu par plāna pārsniegšanu. Ja skaits izskatās nepareizs, atbildiet uz e-pastu vai rakstiet [atbalstam](/lv/contact): to pārbauda cilvēks. Līdz atbildei nekāds darbs skaita dēļ negaida, un 30 dienu periods tiek apturēts.

## Repozitoriju licenču izsniegumi mēnesī

Portāla lietojuma lapa un `rdc plan status -m <machine>` rāda skaitu par pašreizējo kalendāro mēnesi (UTC). Lietotne vienā ierīcē vienā mēnesī tiek skaitīta vienu reizi. Vēl viena licence tai tajā pašā ierīcē, piemēram, no `rdc plan refresh`, netiek skaitīta. Netiek skaitīti arī pašas ierīces veiktie pagarinājumi un neveiksmīgi mēģinājumi.

## Klasteri

Klasteru izmantošana ir daļa no Enterprise līguma, ko sniedz sertificēts vietējais partneris vai tieši Rediacc. Tā nav pašapkalpošanās iespēja.

1. **Mezgls ir ierīce.** Pašu klasteri neskaita, bet katru mezglu, kas darbina lietotnes, skaita.
2. **Izveide ir bez maksas.** Klastera izveidei, mezglu pievienošanai un vadības plaknes uzstādīšanai licences nevajag. Mezglu sāk skaitīt, kad tajā ievieto lietotni, un tā pirmās 7 dienas ir bez maksas, tāpat kā jebkurai ierīcei.
3. **Klastera atzarojums uz esošiem mezgliem** nepievieno ierīci. Katrs repozitorijs atzarotajā klasterī pirmajā lietošanas reizē saņem savu licenci.
4. **Klastera samazināšana** vai likvidēšana atbrīvo tā mezglu vietas.
5. **Augšana neko neaptur.** Klasteris ar vairāk mezgliem, nekā aptver plāns, turpina darboties. Jauns darbs gaida, kā aprakstīts sadaļā [Ja ierobežojums pārsniegts](#over-the-limit).

Ierīču skaitu klasteriem saskaņo pasūtījumā. Lai sāktu sarunu, skatiet [Kontakti](/lv/contact).

## Saistītās lapas

- [Abonements un licencēšana](/lv/docs/subscription-licensing)
- [Licenču pagarināšana ierīcēs](/lv/docs/subscription-licensing-renewal)
