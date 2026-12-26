---
title: "Datu suverenitāte"
description: "Kā Rediacc pašu uzturētā arhitektūra palīdz izpildīt datu rezidences un suverenitātes prasības dažādās jurisdikcijās."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: lv
sourceHash: "3326dac0ddf1fdf6"
---

Daudzas valstis prasa, lai personas dati tiktu glabāti un apstrādāti valsts robežās, vai ierobežo to nosūtīšanu uz ārvalstīm. Repozitoriju dati Rediacc paliek ierīcēs, ko izvēlas klients, tāpēc, novietojot šīs ierīces vajadzīgajā jurisdikcijā, dati paliek tur. Atzarojumi tiek veidoti tajā pašā ierīcē, bet rezerves kopijas nonāk Rediacc mitinātajā krātuvē vai klienta konfigurētos galamērķos.

Šajā lapā ir uzskaitīti attiecīgie tiesību akti. Vai konkrēta izvietošana atbilst tiesību aktam, ir atkarīgs no tā, kur atrodas ierīces un rezerves kopiju galamērķi, un to izlemj klients.

## Ko maina pašu uzturēta sistēma

| Īpašība | Mitināts SaaS | Pašu uzturēts Rediacc |
|----------|-------------|---------------------|
| Repozitorija datu atrašanās vieta | Pakalpojuma sniedzēja datu centri | Klienta ierīces |
| Repozitorija datu pārrobežu nosūtīšana | Atkarīga no pakalpojuma sniedzēja | Datiem, ar kuriem strādā lietotnes, nav, izņemot to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana. Ar Rediacc AI tērzēšanas nonāk pie Anthropic, kas var tās apstrādāt Amerikas Savienotajās Valstīs, Eiropā, Āzijā un Austrālijā un glabā datus Amerikas Savienotajās Valstīs. Rezerves kopijas nonāk konta reģionā vai klienta izvēlētajā galamērķī |
| Šifrēšanas piekļuves dati | Bieži tos pārvalda pakalpojuma sniedzējs | Glabājas klienta konfigurācijā |
| Testa kopijas | Var iziet ārpus klienta kontroles | Atzarojums tajā pašā ierīcē |

## Kas nav vietējs

Rediacc konta pakalpojumu (portālu, licencēšanu, audita žurnālu, neobligāto konfigurāciju krātuvi) Rediacc mitina reģionā, kas izvēlēts reģistrējoties. Tas glabā konta datus, šifrētus konfigurācijas datu objektus un, ja tiek izmantota Rediacc mitinātā rezerves kopiju krātuve, šifrētas rezerves kopijas. Repozitoriju datus tajās tas nevar nolasīt. [Mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana atšķiras: kamēr tie darbojas, tie lasāmā veidā apstrādā komandas, to izvadi un to, ko tie nolasa. Par to, kur atrodas katrs datu veids un kuri izvietojumi ir garantēti vai tiek nodrošināti pēc iespējas, skatiet [Datu reģioni](/lv/docs/data-regions).

Pakalpojums darbojas Cloudflare, ASV uzņēmumā, ja vien klients to nedarbina savā serverī. ES reģionā konfigurācijas, mitinātās rezerves kopijas un audita faili tiek glabāti ES. Konfigurācijas un rezerves kopijas ir šifrētas ar atslēgām, kas ir pie klienta; konta dati Cloudflare ir nolasāmi. Ikviens plāns ar kontu ļauj konta pakalpojumu darbināt savā serverī: skatiet [Lokālā instalācija](/lv/docs/on-premise). Šādam serverim vajag Rediacc parakstītu sertifikātu. Kad sertifikāta derīgums ir beidzies, ierīces no šī servera nepieņem jaunas vai pagarinātas licences. Arī repozitoriju kopēšana un pārvietošana gaida, līdz sertifikāts ir pagarināts. Palaistās lietotnes turpina darboties.

## Jurisdikcijas

Katrā ierakstā ir nosaukts tiesību akts un noteikuma veids, kura izpildi atvieglo pašu uzturēta sistēma. Pirms paļaujaties, pārbaudiet spēkā esošo tekstu.

| Jurisdikcija | Tiesību akts | Attiecīgais noteikums |
|--------------|-----|---------------|
| Eiropas Savienība | [VDAR](https://gdpr-info.eu/) | Nosūtīšanai ārpus ES/EEZ vajag nosūtīšanas mehānismu. Skatiet [Atbilstība VDAR](/lv/docs/legal-gdpr). |
| Ķīna | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Pārrobežu nosūtīšanai var būt vajadzīgs drošības novērtējums. |
| Brazīlija | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Drošības pasākumi un ierobežota starptautiska nosūtīšana. |
| Indija | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Valdība var ierobežot nosūtīšanu uz valstīm, ko tā nosauc. |
| Turcija | [KVKK](https://kvkk.gov.tr/en/) | Starptautiskā nosūtīšana ir ierobežota. |
| Dienvidkoreja | [PIPA](https://www.pipc.go.kr/eng/index.do) | Personas datu šifrēšana glabāšanā un pārraidē. |
| Japāna | [APPI](https://www.ppc.go.jp/en/legal/) | Nosūtīšanai vajag pienācīgu aizsardzību pie saņēmēja. |
| Austrālija | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 par izpaušanu ārvalstīs un APP 11 par drošību. |
| Apvienotie Arābu Emirāti | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Drošības pasākumi un ierobežota nosūtīšana. |
| Saūda Arābija | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Nosūtīšanas ierobežojumi; sagaidāms, ka dati glabājas valstī. |
| Singapūra | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Saprātīga drošība un nosūtīšanas ierobežojumi. |
| Krievija | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Krievijas pilsoņu personas datus glabā serveros Krievijā. |

Tiesību aktiem, kas prasa šifrēšanu vai drošības pasākumus, Rediacc nodrošina tehniskos pasākumus: katra repozitorija šifrēšanu glabāšanā un katra repozitorija izolāciju.

## Datu paturēšana jurisdikcijā

1. Darbiniet ierīces vajadzīgajā valstī vai reģionā.
2. Rezerves kopiju galamērķus norādiet uz krātuvi tajā pašā jurisdikcijā. Skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations).
3. Izvēlieties konta reģionu, kas atbilst juridiskajai prasībai. Izvēle ir neatgriezeniska.

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Datu reģioni](/lv/docs/data-regions)
- [Atbilstība VDAR](/lv/docs/legal-gdpr)
