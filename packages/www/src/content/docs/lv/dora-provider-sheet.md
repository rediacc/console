---
title: "DORA pakalpojumu sniedzēja informācijas lapa"
description: "Pakalpojumu sniedzēja dati, ko finanšu vienība pārraksta savā DORA informācijas reģistrā: juridiskā identitāte, pakalpojumi, datu atrašanās vietas, apakšuzņēmēji, paziņošanas termiņi un piemērojamie tiesību akti."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: lv
sourceHash: "2e99d5a345f79c07"
---

Šajā lapā uzskaitīts, ko finanšu vienība, uz kuru attiecas [Regula (ES) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), parasti pārraksta savā informācijas reģistrā par trešo personu, kas sniedz IKT pakalpojumus (Īstenošanas regula (ES) 2024/2956, veidnes B_02.02, B_05.01 un B_05.02). Tajā norādīts, ko Rediacc nodrošina šodien. Plānotie un vēl neizlaistie punkti atzīmēti kā plānoti. Pakalpojuma klasificēšana, kritiskuma novērtējums un pats reģistrs paliek finanšu vienības ziņā. Atbilstību normatīvajām prasībām skatiet lapā [NIS2 un DORA](/lv/docs/legal-nis2-dora).

## Pakalpojumu sniedzēja identitāte


| Lauks | Vērtība |
|---|---|
| Juridiskais nosaukums | {{legalName}} |
| Reģistrācijas valsts | Igaunija |
| Reģistrs | {{registerName}} |
| Reģistrācijas kods | {{registryCode}} |
| EUID | Jāapstiprina pēc Igaunijas uzņēmumu reģistra izraksta; sniedz pēc pieprasījuma |
| PVN reģistrācijas numurs | {{vatNumber}} |
| Juridiskā adrese | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Igaunija |
| LEI | Nav piešķirts |

## Pakalpojumi un datu atrašanās vietas


### Pakalpojumi un reģistra veidi

| Pakalpojums | Kas tas ir | Pakalpojuma veids reģistrā |
|---|---|---|
| Mitinātais konta pakalpojums | Konta portāls un API adresē `<region>.rediacc.cloud`: pierakstīšanās, organizācijas, abonementi, licenču izsniegšana, šifrēta konfigurāciju glabāšana, mitināta rezerves kopiju krātuve, incidentu ieraksti, mitinātais komandu pakalpojums un MI asistents. | S19, mitināts pakalpojums |
| Lokāli instalēta programmatūra | `rdc` CLI un Rediacc aģents serverī, ko finanšu vienība darbina savās ierīcēs. Repozitoriju dati paliek šajās ierīcēs. | S13 (programmatūras licence) ar S03 (IKT projektu vadība un atbalsts), ja iegādāts atbalsts |

Kuras rindas attiecas, ir atkarīgs no tā, ko finanšu vienība lieto. Reģistra veidi ir ieteicamā atbilstība. Galīgo izvēli vienība izdara pēc sava reģistra noteikumiem.

### Lokālās instalācijas iespēja

Repozitoriji, to Docker dēmoni un dati darbojas ierīcēs, ko pārvalda finanšu vienība, un `rdc` tām piekļūst ar SSH. Strādājošo repozitoriju datus Rediacc apstrādā tikai tad, ja vienība izmanto [mitināto komandu pakalpojumu](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) vai MI asistentu. Mitinātās rezerves kopijas, ja tās izmanto, Rediacc glabā šifrētas ar atslēgām, kas ir klientam. Mitinātā konta pakalpojuma izmantošana licencēm, konfigurācijai un rezerves kopijām joprojām nav obligāta. Skatiet [Arhitektūra](/lv/docs/architecture) un [Datu suverenitāte](/lv/docs/legal-data-sovereignty).

### Datu atrašanās vietas

Konts atrodas vienā reģionā un tur paliek. Reģionu izvēlas reģistrējoties, un vēlāk to nevar mainīt.

| Reģions | Domēns | Atrašanās vieta | Izvietojuma garantija |
|---|---|---|---|
| Eiropa | `eu.rediacc.cloud` | Eiropas Savienība | Konfigurāciju, mitināto rezerves kopiju un audita failu krātuve ES jurisdikcijā, ko nodrošina Cloudflare. Datubāzes izvietojums ir atrašanās vietas norāde. |
| Amerikas Savienotās Valstis | `us.rediacc.cloud` | Ziemeļamerikas austrumi | Atrašanās vietas norādes, pēc labākajām iespējām |
| Āzija un Klusā okeāna reģions | `asia.rediacc.cloud` | Āzija un Klusā okeāna reģions | Atrašanās vietas norādes, pēc labākajām iespējām |

Atrašanās vietas ir Cloudflare reģioni, nevis konkrēti datu centri. Transakciju e-pasts Āzijas un Klusā okeāna reģionam tiek sūtīts no ES galapunkta. Sīkāk lapā [Datu reģioni](/lv/docs/data-regions).

## Apakšuzņēmēji un paziņošanas termiņi


### Apakšuzņēmēji

Saraksts atbilst [Datu apstrādes līguma](/lv/data-processing-agreement) 7. sadaļai. Visi ieraksti ir Rediacc tiešie apakšuzņēmēji (ķēdes 1. līmenis). Datu apstrādes līgumā dziļāks līmenis nav nosaukts.

| Apakšuzņēmējs | Valsts | Līmenis | Funkcija |
|---|---|---|---|
| Cloudflare, Inc. | Amerikas Savienotās Valstis; globāls tīkls | 1 | Konta portāla un API mitināšana (Workers), konta datubāze (D1), Rediacc mitinātā rezerves kopiju krātuve un objektu krātuve (R2), satura piegāde, DNS, veidlapu aizsardzība pret robotiem (Turnstile), mitinātā komandu pakalpojuma un MI asistenta konteineri un darbību pārskatu glabāšana (Analytics Engine). Tikai ja klients ir pieņēmis tekstu par Rediacc AI: tērzēšanas nodošana uzņēmumam Anthropic (AI Gateway) un šo pieprasījumu žurnāls bez jautājumiem un atbildēm |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | AWS reģions, kas apkalpo konta reģionu | 1 | Transakciju e-pasta piegāde, piemēram, pierakstīšanās saites, paziņojumi un rēķini |
| Hostinger | Eiropas Savienība (virtuālie serveri) | 1 | Telemetrijas un novērojamības galapunkts, kas saņem telemetrijas datus un pakalpojumu žurnālus |
| Anthropic Ireland, Limited | Īrija; apstrāde Amerikas Savienotajās Valstīs, Eiropā, Āzijā un Austrālijā, glabāšana Amerikas Savienotajās Valstīs; drošuma pārbaužu, atbalsta un drošības incidentu vajadzībām arī citās valstīs, kur darbojas Anthropic vai tā uzņēmumu grupa | 1 | Tikai ja klients ir pieņēmis tekstu par Rediacc AI: atbildēšana tērzēšanā ar MI modeli |

Modeļa pakalpojumu sniedzējs, ko klients pievieno MI asistentam vai savam MI aģentam, nav apakšuzņēmējs, jo klients to izvēlas pats un līgums ar to ir klientam. Rediacc AI pakalpojumu sniedzēji ir apakšuzņēmēji, jo tos izvēlas Rediacc un līgums ar tiem ir Rediacc.

### Paziņošanas termiņi

| Notikums | Termiņš |
|---|---|
| Apakšuzņēmēja pievienošana vai nomaiņa | Vismaz 30 dienas pirms izmaiņas, atjauninot Datu apstrādes līgumu un paziņojot uz konta e-pasta adresi. Pamatots iebildums šajā termiņā var novest pie skarto pakalpojumu izbeigšanas ar priekšapmaksāto maksu atmaksu. Rediacc AI gadījumā īpašnieks vai administrators pilnvaro abus tekstā par to nosauktos uzņēmumus, šo tekstu pieņemot, un tie no tā brīža drīkst strādāt. |
| Būtiska Pakalpojumu sniegšanas noteikumu maiņa | Vismaz 30 dienas pirms tā stājas spēkā |
| Cenas maiņa | Vismaz 30 dienas (mēneša) vai 60 dienas (gada) pirms norēķinu perioda, kurā tā tiek piemērota |
| Būtiska pārkāpuma novēršana pirms līguma izbeigšanas | 30 dienas pēc paziņojuma teksta formā |
| Konta datu eksports pēc līguma izbeigšanas | 30 dienu laikā, pēc tam dzēšana no aktīvajām sistēmām |
| Drošības incidents uzņēmumā Rediacc | Agrīns brīdinājums 24 stundu laikā un paziņojums 72 stundu laikā, abi skaitot no brīža, kad Rediacc par incidentu uzzina, un galīgais ziņojums viena mēneša laikā pēc paziņojuma. Skatiet [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response). |

Pirmais paziņojums pēc labākajām iespējām 4 stundu laikā pēc tam, kad Rediacc uzzina par incidentu, organizācijām ar DORA profilu ir plānots un vēl nav ieviests. Kamēr nav nosaukts aizvietotājs un otrs izsaukšanas ceļš, tas paliek solījums pēc labākajām iespējām, nevis garantija. Līdz tā ieviešanai 24 stundu agrīnais brīdinājums attiecas uz visām organizācijām.

## Piemērojamie tiesību akti


Pakalpojumu sniegšanas noteikumiem piemēro Igaunijas Republikas tiesību aktus. Ievērojot Noteikumu normas par strīdiem, izņēmuma jurisdikcija ir Harju apriņķa tiesai (Harju Maakohus) Tallinā. Šķīrējtiesas sadaļa attiecas tikai uz klientiem, kuru galvenā uzņēmējdarbības vieta ir Amerikas Savienotajās Valstīs.

## Paziņojumi par incidentiem un saziņa


### Kontaktpersona incidentiem

| Nolūks | Kontakts |
|---|---|
| Drošības incidenti un ziņojumi par ievainojamībām | [security@rediacc.com](mailto:security@rediacc.com) |
| Jautājumi par līgumu, datu aizsardzību un apakšuzņēmējiem | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc paziņojumi par incidentiem skartās organizācijas īpašniekiem, administratoriem un drošības kontaktpersonai nonāk portālā un e-pastā. Atsevišķa DORA kontaktadrese katrai organizācijai ir plānota un vēl nav ieviesta.

### Plānots un vēl nav ieviests

- Pirmais paziņojums pēc labākajām iespējām 4 stundu laikā pēc uzzināšanas organizācijām ar DORA profilu.
- DORA kontaktadrese katrai organizācijai kā incidentu paziņojumu saņēmēja.
- DORA incidentu ziņojumu melnraksti Komisijas veidnēs finanšu vienības pašas ziņošanai.
- Rediacc identifikācijas bloks (juridiskais nosaukums, reģistrācijas kods, EUID, LEI, ja tāds ir) uz katra incidenta paziņojuma.

### Kas paliek finanšu vienības ziņā

- Informācijas reģistrs un tā kritiskuma novērtējums.
- Incidentu klasificēšana un izvēle, ko iesniegt kompetentajai iestādei.
- Līguma noteikumi ārpus šīs lapas, testēšanas programma un informācija vadības struktūrai.
