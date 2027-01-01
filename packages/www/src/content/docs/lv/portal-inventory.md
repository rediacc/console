---
title: Portāla inventārs
description: "Uzreiz redziet, vai ar katru serveri viss kārtībā: statusa kartīte katrai ierīcei un cik tiek izmantots rezerves kopiju krātuves, ierīču un MI kredītu."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: lv
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portāla inventārs

Inventārs ir portāla sākumlapa adresē **/account/dashboard**. Tas uzreiz atbild uz diviem jautājumiem: cik liela plāna daļa ir izmantota un vai katra ierīce ir darbspējīga.

## Lietojuma josla

Joslā virs kartītēm ir trīs lauciņi šādā secībā:

- **Rezerves kopiju krātuve** rāda, cik daudz mitinātās rezerves kopiju vietas ir izmantots no plāna kvotas. Ja ierīces ziņo, ka pēdējo 24 stundu laikā kāda rezerves kopija nav izdevusies, lauciņš parāda arī šādu kopiju skaitu un to, cik ierīču atbildēja.
- **Ierīces** rāda, cik ierīču ir ieskaitītas no skaita, ko aptver plāns, un cik ir jaunas. Jaunu ierīci sāk ieskaitīt pēc 7 dienām.
- **MI kredīti** rāda atlikušos kredītus vai **Izmantojat savu pakalpojumu sniedzēju**, ja organizācija izmanto savu modeļu pakalpojumu sniedzēju.

Katrs lauciņš aizpildās, tiklīdz pienāk tā atbilde, tāpēc lēna atbilde nekad neaizkavē pārējos.

## Ierīču kartītes

Zem joslas katrai atbloķētās konfigurācijas ierīcei ir viena kartīte. Tiešsaistes kartītē redzami:

- **Datu krātuves**, **atmiņas** un **konteineru** rādītāji.
- Operētājsistēma, vCPU skaits un darbības laiks.
- Repozitoriji, sagrupēti pēc stāvokļa: darbojas, piemontēts vai apturēts.
- **Rezerves kopijas**: repozitoriju skaits, kam izveidota un pārbaudīta rezerves kopija, pēdējās palaišanas vecums un brīdinājums, ja strādājošam repozitorijam nav rezerves kopijas.
- Atzīmes par sertifikātiem un tuvāko to derīguma beigām, pēdējo krātuves integritātes pārbaudi un derīgajām licencēm.

Ierīce, kas neatbild, tiek rādīta ar bezsaistes kartīti un norādi pārbaudīt, vai tā ir ieslēgta un sasniedzama. Kartītes atsvaidzināšanas poga no jauna nolasa tikai šo ierīci. **Skatīt ierīci** atver pašas ierīces lapu.

Lai redzētu kartītes, konfigurācijai jābūt atbloķētai. Kamēr tā ir bloķēta, lapā tiek rādīts paziņojums par bloķēšanu. Ja plānā nav iekļauta tīmekļa konsole, lapā ir saite uz plānu, un, ja atbloķētajā konfigurācijā nav nevienas ierīces, lapa to pasaka.

## Ierīces vai repozitorija lapa

Abas lapas sākas ar to, kāds ir pašreizējais stāvoklis. Skaitļi tiek iegūti no pašas ierīces dažas sekundes pēc lapas atvēršanas.

Zemāk ir biežāk veiktās darbības, piemēram, kopija, rezerves kopija ar pārbaudi vai ieskats žurnālā. Šī ierīce vai repozitorijs jau ir ierakstīts. Pēc tam ierīces lapā uzskaitīti tās repozitoriji, bet repozitorija lapā redzamas tā jaunākās palaišanas. Pilns komandu saraksts atveras no vienas rindas vēl zemāk.

**Nosaukumi bez lietotnes** uzskaita repozitorijus, ko iestatījumi norāda ierīcei, bet ierīcē to nav. **Noņemt nosaukumu** vēlreiz pārbauda ierīci un pajautā, pirms kaut ko maina.

## Pieprasīt vēl

Organizācijas administratoriem katrā lietojuma lauciņā ir poga **Pieprasīt vēl**. Tā atver dialoglodziņu, kurā jānorāda vajadzīgais apjoms un var pievienot piezīmi. Iesniedzot pieprasījumu, lauciņā pogas vietā tiek rādīts gaidošais apjoms. Katram veidam vienlaikus var būt atvērts tikai viens pieprasījums.
