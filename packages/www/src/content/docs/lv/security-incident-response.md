---
title: "Reaģēšana uz drošības incidentiem"
description: "Kā Rediacc rīkojas ar saviem drošības incidentiem: pakāpeniski paziņojumi klientiem, VDAR 33. panta 3. punkta lauki, CRA ziņošanas ceļš un tas, ko saņem klienti."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: lv
sourceHash: "5872c4e2491707fc"
---

Šajā lapā ir aprakstīts, kas notiek, ja drošības incidents ir pašam Rediacc, piemēram, tā sistēmu kompromitēšana vai aktīvi izmantota ievainojamība tā produktos. Incidentus paša klienta repozitorijos izmeklē un par tiem ziņo klients, un Rediacc nodrošina pierādījumu rīkus ([Reaģēšana uz incidentiem](/lv/docs/incident-response)). Ziņojumiem par ievainojamībām no ārpuses piemēro [atklāšanas politiku](/lv/docs/security-disclosure-policy).

## Posmi

Katram incidentam ir laika atskaite, kas sākas brīdī, kad Rediacc par to uzzina. Informāciju izpauž pa posmiem, jo pirmajā dienā pilna aina reti ir zināma un VDAR 33. panta 4. punkts ļauj sniegt informāciju pakāpeniski.

| Posms | Termiņš | Saturs |
|---|---|---|
| Agrīnais brīdinājums | 24 stundu laikā | Līdz šim zināmais un tas, vai ir aizdomas par ļaunprātīgu rīcību |
| Paziņojums | 72 stundu laikā | Incidenta raksturs, sākotnējais novērtējums un veiktie pasākumi |
| Galīgais ziņojums | Viena mēneša laikā pēc paziņojuma; 14 dienas pēc tam, kad aktīvi izmantotai ievainojamībai pieejams labojošs vai mazinošs pasākums | Detalizēts apraksts, pamatcēlonis, kā arī veiktie un notiekošie pasākumi |

## 33. panta 3. punkta lauki

Katrā posmā ir četri VDAR 33. panta 3. punkta elementi:

1. Pārkāpuma raksturs, norādot datu subjektu un ierakstu kategorijas un aptuveno skaitu.
2. Kontaktpunkta nosaukums un kontaktinformācija.
3. Iespējamās sekas.
4. Veiktie vai ierosinātie pasākumi, tostarp pasākumi nelabvēlīgās ietekmes mazināšanai.

Vēl nezināma vērtība ir attiecīgi atzīmēta, norādot datumu, līdz kuram tā būs zināma.

## Ko saņem klienti

Ja incidents skar organizāciju:

- Katrs posms pienāk kā portāla paziņojums un e-pasts īpašniekiem, administratoriem un drošības kontaktpersonai. Paziņojumu iestatījumi neattiecas, jo tie ir drošības ziņojumi.
- Portāla josla ved uz incidenta lapu, kurā ir redzams katrs publicētais posms.
- Katrā posmā drošības rīkiem ir pieejama STIX 2.1 pakotne ar kompromitēšanas indikatoriem.

Organizācija, ko incidents neskar, neko nesaņem. Drošības kontaktpersonu portālā iestata īpašnieki un administratori.

## Ziņošana uzraudzības iestādēm

- **VDAR.** Ja Rediacc ir apstrādātājs, pakāpeniskais paziņojums bez nepamatotas kavēšanās informē pārzini (33. panta 2. punkts), un pārzinis izlemj par paziņošanu savai iestādei. Ja Rediacc ir pārzinis, tas paziņo kompetentajai uzraudzības iestādei 72 stundu laikā, ja tas ir iespējams (33. panta 1. punkts).
- **Kibernoturības akts.** No 2026. gada 11. septembra Regulas (ES) 2024/2847 14. pants prasa ražotājam ziņot par aktīvi izmantotu ievainojamību vai smagu incidentu izraudzītajai CSIRT un ENISA, izmantojot vienoto ziņošanas platformu, tajos pašos 24 stundu, 72 stundu un galīgajā solī. Viens incidenta ieraksts kalpo gan paziņojumam klientam, gan iesniegumam.

## Ziņošana par iespējamu incidentu

Ikviens, kam ir aizdomas par incidentu, kas skar Rediacc, tostarp klients, kurš pamana negaidītu kādas Rediacc komponentes uzvedību, raksta uz [security@rediacc.com](mailto:security@rediacc.com).

## Saistītās lapas

- [Ievainojamību atklāšanas politika](/lv/docs/security-disclosure-policy)
- [Reaģēšana uz incidentiem](/lv/docs/incident-response)
- [Incidentu ziņojumi](/lv/docs/incident-reports)
