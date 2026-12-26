---
title: "Atbilstība HIPAA"
description: "Kā Rediacc šifrēšanas un izolācijas arhitektūra atbilst HIPAA aizsardzības prasībām veselības informācijai."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: lv
sourceHash: "25d5c42c279aecac"
---

Veselības apdrošināšanas pārnesamības un atbildības likums (HIPAA) nosaka ASV standartus aizsargājamās veselības informācijas (PHI) aizsardzībai, ko glabā likuma aptvertās struktūras un to darījumu partneri. Pilns teksts: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc nodrošina tehniskos aizsardzības pasākumus. Atbilstībai HIPAA vajadzīgas arī politikas, riska analīze, apmācība un līgumi, ko nesniedz neviena programmatūra.

## Tehniskie aizsardzības pasākumi

| Prasība | Atsauce | Rediacc iespēja |
|-------------|-----------|--------------------|
| Piekļuves kontrole | 45 CFR 164.312(a) | Autentifikācija ar SSH atslēgu, API pilnvaras ar ierobežotu tvērumu un piesaisti IP adresei, izolācija starp repozitorijiem. |
| Audita kontrole | 45 CFR 164.312(b) | Audita žurnāls aptver autentifikāciju, API pilnvaras, konfigurāciju krātuvi, licencēšanu un darbības ar ierīcēm, ar pārskatīšanu pa lietotājiem un komandām un JSON eksportu. |
| Integritāte | 45 CFR 164.312(c) | Atzarojumi saglabā sākotnējo datu kopiju pirms izmaiņas. `rdc repo admin validate` pārbauda šifrēto repozitoriju, tā failu sistēmu un konfigurāciju. |
| Šifrēšana | 45 CFR 164.312(a)(2)(iv) | Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. Konfigurāciju krātuve tiek šifrēta klienta pusē. |
| Pārraides drošība | 45 CFR 164.312(e) | Attālās darbības notiek caur SSH, un rezerves kopēšana pārsūta šifrētus sējumus. |

## Administratīvie un fiziskie aizsardzības pasākumi

| Prasība | Rediacc iespēja |
|-------------|--------------------|
| Darbinieku piekļuve | API pilnvaras ar ierobežotu tvērumu un piekļuve pa komandām; noņemot no komandas, pilnvaras tiek atsauktas. |
| Drošības incidenti | Audita žurnāls reģistrē, kurš ko darīja tajās darbībās, ko tas aptver. Plūsmas ieraksti maksas plāniem, kas rāda apjomu un galamērķi, nevis saturu, ir plānoti un vēl nav pieejami Rediacc mitinātajos kontos. Īpašs HIPAA pārskats netiek veidots. |
| Darbības nepārtrauktības plānošana | Šifrētas rezerves kopijas vairākos galamērķos ar `rdc repo push` un `rdc repo pull` un atzarojumi atjaunošanai. |
| Telpu un iekārtu drošība | Ierīces pārvalda klients. Nepiemontēts repozitorijs ir šifrēts sējums, ko bez piekļuves datiem nevar izlasīt. |

## Darījumu partneru līgumi

Rediacc programmatūra darbojas klienta infrastruktūrā. Repozitoriju dati neiet caur Rediacc sistēmām, izņemot mitinātās rezerves kopijas, kas ir šifrētas ar atslēgām, kuras ir klientam, un to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana, kad klients tos izmanto. Rediacc pats nepiedāvā BAA. Rediacc AI nedrīkst izmantot ar veselības datiem. Darījumu partnera līgums (BAA) parasti vajadzīgs ar infrastruktūras pakalpojumu sniedzēju, piemēram, mākoņa vai kolokācijas uzņēmumu.

Neobligātā konfigurāciju krātuve caur Rediacc kontu serveri sinhronizē klienta pusē šifrētas konfigurācijas, ko tas nevar atšifrēt. Vai Rediacc konta pakalpojumam vajadzīgs BAA, ir atkarīgs no tā, ko organizācija tajā glabā. Neierakstiet PHI konfigurācijas ierakstos, repozitoriju nosaukumos un tagos un nostāju saskaņojiet ar juristu.

## Izstrādes kopijas

PHI repozitorija atzarojumā ir PHI. Rediaccfile `up()` āķi pēc atzarošanas var palaist pašas organizācijas skriptus, lai noņemtu PHI un pilnvaras. Rediacc datus neanonimizē, tāpēc pārbaudiet rezultātu, pirms izstrādātāji lieto kopiju.

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Drošības modelis](/lv/docs/security-model)
