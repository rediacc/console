---
title: "NIS2 un DORA"
description: "Kā Rediacc atbilst ES NIS2 kiberdrošības direktīvas un DORA digitālās darbības noturības prasībām."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: lv
sourceHash: "a0e6498565264559"
---

NIS2 un DORA nosaka kiberdrošības un darbības noturības prasības kritiskajām nozarēm un ES finanšu sektoram. Rediacc nodrošina tehniskos kontroles pasākumus un pierādījumus par incidentiem. Atzīšana par būtisku vienību, riska novērtējumi un iesniegumi iestādēm paliek organizācijas ziņā.

## NIS2

[Direktīva (ES) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) attiecas uz „būtiskām” un „svarīgām” vienībām.

| Prasība | Rediacc iespēja |
|-------------|--------------------|
| Riska pārvaldība (21. pants) | Katra repozitorija šifrēšana glabāšanā, repozitoriju savstarpēja izolācija, piekļuve ierīcēm tikai ar SSH, audita žurnāls. |
| Incidentu risināšana (21. panta 2. punkta b) apakšpunkts) | Maksas plānos katra repozitorija tīkla plūsmas ieraksti tam izvēlētajā līmenī un izmeklēšanas laika līnija. Plūsmas ieraksti rāda apjomu un galamērķi, nevis saturu. |
| Darbības nepārtrauktība (21. panta 2. punkta c) apakšpunkts) | `rdc repo push` un `rdc repo pull` šifrētiem rezerves kopiju galamērķiem, kā arī atzarojumi atgriešanai iepriekšējā stāvoklī. |
| Piegādes ķēde (21. panta 2. punkta d) apakšpunkts) | Repozitoriju dati paliek klienta ierīcēs, izņemot mitinātās rezerves kopijas un to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana. Mitinātās rezerves kopijas tiek glabātas šifrētas pie ASV uzņēmuma Cloudflare. Rediacc konta pakalpojums joprojām ir piegādātājs, ja vien klients to nedarbina pats. Ar Rediacc AI Anthropic ir vēl viens piegādātājs ķēdē. |
| Tīkla drošība (21. panta 2. punkta e) apakšpunkts) | Katram repozitorijam savs Docker dēmons un tīkls. |
| Šifrēšana (21. panta 2. punkta h) apakšpunkts) | Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. Konfigurāciju krātuve tiek šifrēta klienta pusē. |
| Piekļuves kontrole (21. panta 2. punkta i) apakšpunkts) | SSH atslēgas, API pilnvaras ar ierobežotu tvērumu un IP piesaisti, neobligāta divu faktoru autentifikācija. |
| Ziņošana par incidentiem (23. pants) | Incidenta deklarēšana palaiž 24 stundu un 72 stundu termiņu atskaiti. Galīgā ziņojuma mēnesi skaita no paziņojuma. |

### Ziņošana par incidentiem

Incidenta deklarēšana reģistrē brīdi, kad par to kļuva zināms, un no tā skaita trīs termiņus: 24 stundas agrīnajam brīdinājumam, 72 stundas paziņojumam un vienu kalendāro mēnesi pēc paziņojuma galīgajam ziņojumam. Katrā posmā sagatavo parakstītu ziņojumu PDF, JSON un STIX 2.1 formātā ar lauku atbilstību direktīvai.

Vai incidents ir būtisks un ko nosūtīt CSIRT vai kompetentajai iestādei, izlemj klients, un viņš pats arī iesniedz ziņojumu. Skatiet [Reaģēšana uz incidentiem](/lv/docs/incident-response) un [Incidentu ziņojumi](/lv/docs/incident-reports).

## DORA

[Regula (ES) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) attiecas uz bankām, apdrošinātājiem, ieguldījumu sabiedrībām un kriptoaktīvu pakalpojumu sniedzējiem.

| Prasība | Rediacc iespēja |
|-------------|--------------------|
| IKT riska pārvaldība (6. pants) | Šifrēšana, izolācija, audita žurnāls un rezerves kopijas kā tehniskās kontroles slānis. |
| Aizsardzība (9. pants) | Katra repozitorija šifrēšana glabāšanā, repozitoriju savstarpēja izolācija, piekļuve tikai ar SSH. |
| Atklāšana (10. pants) | Anomāliju detektori izsniedz drošības paziņojumu par neparastu datplūsmu, salīdzinot ar katra repozitorija apgūto parasto līmeni. Tie nepierāda pārkāpumu un aptver tikai repozitorijus, kam maksas plānā ir ieslēgta plūsmu tveršana. Audita žurnāls ļauj pārskatīt darbības pa lietotājiem un komandām. |
| Reaģēšana un atkopšana (11. pants) | Atzarojumi atgriešanai iepriekšējā stāvoklī un atkopšanas testēšanai, kā arī rezerves kopijas vairākos galamērķos. |
| IKT trešo personu risks (28.-30. pants) | Repozitoriju dati paliek iestādes infrastruktūrā, izņemot mitinātās rezerves kopijas un to, ko nolasa mitinātais komandu pakalpojums un MI tērzēšana. Mitinātās rezerves kopijas tiek glabātas šifrētas pie ASV uzņēmuma Cloudflare. Rediacc konta pakalpojuma izmantošana joprojām var būt jāreģistrē kā IKT pakalpojums. |
| Noturības testēšana (24.-27. pants) | Testējiet atzarojumā, nevis produkcijas vidē. |

### Testēšana atzarojumā

1. Atzarojiet produkcijas vides repozitoriju ar `rdc repo fork`.
2. Izpildiet testus atzarojumā.
3. Izdzēsiet atzarojumu ar `rdc repo delete name:tag`.

Atzarojums ir kopija tajā pašā ierīcē, un tajā ir produkcijas vides dati, tāpēc piekļuves kontrole un datu attīrīšana uz to attiecas tāpat kā uz produkcijas vidi.

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response)
