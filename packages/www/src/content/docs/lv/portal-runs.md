---
title: Izpildes portālā
description: "Pēdējo 30 dienu vēsture: katra ierīcēs izpildītā komanda ar filtriem, rezultātu, soļiem un saiti uz sīkāku informāciju."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: lv
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Izpildes portālā

Lapa „Izpildes” adresē **/account/console/runs** ir komandu vēsture. Katra komanda, ko izpilda organizācijas izpildītājs, atstāj rindu, tāpēc lapā nav jānorāda ierīce. Neveiksmīga izpilde un uzreiz pabeigta izpilde ir sarakstā tāpat kā visas citas.

## Filtru pogas

Četras pogas sašaurina sarakstu. Aktīva vienmēr ir tieši viena, un, to mainot, saraksts atkal sākas no jaunākās izpildes:

- **Manas izpildes** rāda izpildes, ko sācis pierakstītais lietotājs. Tā ir izvēlēta, atverot lapu.
- **Komandas izpildes** rāda lietotāja komandas izpildes.
- **Notiek** rāda izpildes, kas vēl nav beigušās.
- **Neizdevušās** rāda izpildes, kas beigušās ar kļūmi.

Teksta lauks virs tabulas filtrē ielādētās rindas pēc komandas, ierīces vai repozitorija.

## Izpilžu saraksts

Rindas ir sakārtotas no jaunākās, pa 25, 50 vai 100 lapā, un pārlapojamas ar **Atpakaļ** un **Tālāk**. Kopējais skaits lapā netiek rādīts, jo visu organizācijas izpilžu saskaitīšana prasītu vairāk resursu, nekā saraksts ir vērts. Pašreizējā lapa tiek nolasīta no jauna ik pēc dažām sekundēm, tāpēc notiekošas izpildes rinda seko izpildītājam bez pārlādes.

Katrā rindā redzams:

- **Komanda**: komandas ceļš, piemēram, `repo up` izpilde.
- **Ierīce**: ierīce, kurā tā izpildīta. Lauks ir tukšs, ja izpildē ierīce nav norādīta.
- **Stāvoklis** kā nozīmīte: Notiek, Atvienota, Izdevās, Brīdinājumi, Neizdevās, Atcelta vai Zudusi. „Zudusi” nozīmē, ka izpildītājs vairs neziņo par izpildi, tāpēc tās iznākums nav zināms.
- **Sākts**: relatīvs laiks.
- **Soļi**: salikta josla izpildei, kas paziņojusi soļus ar laikiem. Atverot to, soļi ir uzskaitīti, sākot ar lēnāko.
- **Izpildes dati**: saite uz [izpildes lapu](/lv/docs/portal-run-detail).

Ja neviena izpilde neatbilst pogai un tekstam, tabulā rindu vietā ir paziņojums par to. Izpildes glabā 30 dienas un pēc tam dzēš, tāpēc vecāka vēsture sarakstā nav.
