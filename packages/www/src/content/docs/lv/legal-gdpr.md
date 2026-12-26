---
title: "Atbilstība VDAR"
description: "Kā Rediacc pašu uzturētā arhitektūra atbilst VDAR prasībām par datu aizsardzību un privātumu."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: lv
sourceHash: "4e6639f4d91efa43"
---

Vispārīgā datu aizsardzības regula (VDAR) nosaka, kā ES tiek vākti, apstrādāti un glabāti fizisku personu dati. Pilns teksts: [Regula (ES) 2016/679](https://gdpr-info.eu/).

Rediacc mitina pats klients, tāpēc repozitoriju dati paliek klienta ierīcēs un klients izlemj, kas tajos ir. Šī lapa sasaista attiecīgos pantus ar produkta darbību. Juridiskā atbildība paliek pārzinim.

## Pantu atbilstība

| Pants | Prasība | Rediacc iespēja |
|---------|-------------|--------------------|
| [5. pants](https://gdpr-info.eu/art-5-gdpr/), principi | Datu minimizēšana, integritāte, konfidencialitāte | Atzarojumi tiek veidoti tajā pašā ierīcē bez pārsūtīšanas tīklā. Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. |
| [17. pants](https://gdpr-info.eu/art-17-gdpr/), dzēšana | Personas datu dzēšana pēc pieprasījuma | `rdc repo delete` noņem no ierīces repozitoriju un tā datus. Par rezerves kopijām skatiet sadaļu Dzēšana zemāk. |
| [25. pants](https://gdpr-info.eu/art-25-gdpr/), integrēta aizsardzība | Privātums pēc noklusējuma | Šifrēšana vienmēr ir ieslēgta. Repozitoriji ir izolēti cits no cita. Konfigurāciju krātuve tiek šifrēta klienta pusē. |
| [28. pants](https://gdpr-info.eu/art-28-gdpr/), apstrādātājs | Apstrāde, ko veic trešā puse | Atzarojumi un kloni paliek klienta ierīcēs. Rezerves kopijas nonāk klienta izvēlētos galamērķos; Rediacc mitinātā krātuve darbojas pie ASV uzņēmuma Cloudflare un saņem tās šifrētas. Attiecībā uz to, ko nolasa mitinātais komandu pakalpojums un MI tērzēšana, apstrādātājs ir Rediacc. |
| [30. pants](https://gdpr-info.eu/art-30-gdpr/), reģistri | Apstrādes reģistrs | Audita žurnāls aptver autentifikāciju, API pilnvaras, konfigurāciju krātuves darbības, licencēšanu un darbības ar ierīcēm, un to var eksportēt JSON formātā no portāla aktivitātes lapas. |
| [32. pants](https://gdpr-info.eu/art-32-gdpr/), drošība | Atbilstoši tehniskie pasākumi | Šifrēšana glabāšanā, izolācija katram repozitorijam, piekļuve ierīcēm tikai ar SSH, API pilnvaras ar ierobežotu tvērumu un neobligāta divu faktoru autentifikācija. |
| [33. pants](https://gdpr-info.eu/art-33-gdpr/), paziņošana par pārkāpumu | Paziņošana 72 stundu laikā | Incidentu pulksteņi skaita 72 stundas no brīža, kad par incidentu kļūst zināms, un posmu ziņojumu lauki atbilst 33. panta 3. punktam. |

## Dzēšana

`rdc repo delete` noņem repozitorija sējumu ierīcē. Divas lietas paliek, ja par tām neparūpējas atsevišķi:

- **Rezerves kopijām mākonī** termiņš beidzas pēc sava grafika. Lai tās dzēstu agrāk, pievienojiet `--purge-backups`: dzēšana sākas, kad beidzas kontam noteiktā [dzēšanas atlikšana](/lv/docs/backup-restore-retention#delayed-destruction), pēc noklusējuma pēc 7 dienām. Ja atlikšana ir 0, dzēšana sākas uzreiz.
- **Arhivētie konfigurācijas ieraksti.** Izdzēsta atzarojuma konfigurācijas ierakstu var atjaunot, līdz to neatgriezeniski izdzēš ar `rdc repo admin archive purge <name>`, kas izdzēš arī tā diska atslēgu.

Kopijas citās ierīcēs, rezerves kopijas citos galamērķos un eksporti klientam jānoņem pašam.

## Paziņošana par pārkāpumu

Maksas plānos reaģēšana uz incidentiem iedarbina 24 stundu un 72 stundu pulksteņus, kad tiek pasludināts incidents. Galīgā ziņojuma mēnesi skaita no paziņojuma. Izvēlēto repozitoriju tīkla plūsmas ieraksti ir plānoti un vēl nav pieejami Rediacc mitinātajos kontos. Tie rāda apjomu un galamērķi, nevis saturu. Vai par pārkāpumu jāpaziņo un kas jāiesniedz, izlemj pārzinis. Skatiet [Incidentu ziņojumi](/lv/docs/incident-reports).

## Kopijas ārpus produkcijas vides

Produkcijas vides atzarojumā ir produkcijas vides dati. Rediaccfile `up()` āķis pēc atzarošanas var palaist datu attīrīšanas skriptus, piemēram, noņemt personas datus no datubāzēm un pilnvaras no sesijām, lai izstrādes kopijās būtu struktūra bez identitātēm. Rediacc šādus skriptus automātiski nepalaiž; tie ir paša klienta skripti.

## Pārzinis un apstrādātājs

Attiecībā uz repozitoriju datiem klients ir gan pārzinis, gan apstrādātājs. Attiecībā uz to, ko [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana nolasa no repozitorijiem, apstrādātājs ir Rediacc. Ja organizācija ir pieņēmusi tekstu par Rediacc AI, tērzēšanā kā Rediacc apakšapstrādātājs atbild Anthropic Ireland, Limited, un Cloudflare, Inc. to pārsūta. Rediacc uztur konta pakalpojumu, kas apstrādā konta datus, piemēram, dalībnieku e-pasta adreses, licencēšanas ierakstus un audita notikumus, un glabā konfigurācijas un mitinātās rezerves kopijas, kas šifrētas ar atslēgām, kuras ir klientam. Pakalpojums darbojas pie ASV uzņēmuma Cloudflare, ja vien klients to neuztur savā serverī. Reģiona izvēle ir neatgriezeniska: skatiet [Datu reģioni](/lv/docs/data-regions).

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Datu suverenitāte](/lv/docs/legal-data-sovereignty)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
