---
title: Vykdymo informacija portale
description: Vieno vykdymo puslapis su jo būsena, autoriumi, trukme, žingsniais ir išvestimi bei mygtukais „Vykdyti dar kartą“ ir „Vykdyti dabar“.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: lt
sourceHash: "774576272a299b44"
---

# Vykdymo informacija portale

Kiekvienas išsaugotas vykdymas turi puslapį **/account/console/runs/:runId**, kurį atveria nuoroda **Vykdymo informacija** puslapio [Vykdymai](/lt/docs/portal-runs) eilutėje. Jo antraštė yra „komanda įrenginyje“, o po ja mažu šriftu rodomas vykdymo identifikatorius.

## Užrakinta konfigūracija

Vykdymo išvestis yra užšifruota organizacijos konfigūracijos raktu. Kol konfigūracija užrakinta, puslapyje rodoma tik spyna, užrašas **Atrakinkite, kad peržiūrėtumėte šį vykdymą** ir raginimas atrakinti. Kol konfigūracija neatrakinta, apie vykdymą niekas nenuskaitoma ir nerodoma, nes net komanda ir būsena atskleistų, kas buvo vykdoma.

## Duomenys

Atrakinus, puslapyje rodoma:

- **Būsena** tekstu ir ženkleliu.
- **Vykdė**: prisijungęs naudotojas arba komandos narys.
- **Pradėta**, naršyklės vietiniu laiku.
- **Trukmė** arba **Vykdoma**, kol vykdymas nebaigtas.
- **Klaidos kodas**, jei vykdymas nepavyko.

Po duomenimis yra vykdymo kortelė. Pokalbyje ir komandos puslapyje vykdymas rodomas ta pačia kortele.

## Rezultatas ir išvestis

Kortelėje yra du skirtukai:

- **Vykdymas** rodo žingsnius, kiekvieno laiką pranešusio žingsnio trukmę ir rezultatą. Nepavykęs vykdymas nurodo, kodėl nepavyko ir kas po jo liko.
- **Išvestis** rodo tekstą tokį, koks buvo išvestas, ne daugiau kaip paskutinius 8 KB. **Kopijuoti** nukopijuoja jį į mainų sritį, o kai išvesties buvo daugiau, mygtuke parašyta **Kopijuoti (dalį)**.

Asistento įvykdytos komandos išsaugota išvestis atveriama vienu **Rodyti išvestį** paspaudimu, nes joje gali būti nuo asistento paslėptų reikšmių. Jei vykdymas nieko neišvedė, parašyta **Išvestis neįrašyta.** Jei dabartiniu raktu išvestis neatveriama, parašyta **Nepavyko atverti išvesties.**

## Tebevykstanti užduotis

Tebevykstantis atsietas vykdymas seka savo užduotį įrenginyje, o žingsniai kortelėje atsiranda iškart, kai tik gaunami. Baigtas vykdymas į vykdytoją nesikreipia, todėl įrenginys, nebežinantis apie užduotį, negali išsaugoto atsakymo paversti klaida.

## Vykdyti dar kartą ir Vykdyti dabar

**Vykdyti dar kartą** įrašytą komandos eilutę įveda į asistento teksto laukelį ir nieko nevykdo, todėl paspaudus Enter vis tiek atliekamos visos įprastos patikros. Slaptų reikšmių maskavimo pašalintos parinktys paliekamos tuščios ir išvardijamos po **Įveskite iš naujo**, o parinktys, kurių šioje versijoje nebėra, praleidžiamos ir išvardijamos. Mygtukas laukia, kol vykdymas atsakys, o jei komandos nebėra, jis neaktyvus ir nurodoma priežastis.

**Vykdyti dabar** rodomas tik vykdymo autoriui ir tik tada, kai komanda nieko nenaikina ir neturėjo maskuotų argumentų. Vienu paspaudimu pateikiami įrašyti argumentai ir atveriamas naujo vykdymo puslapis. Jei vykdymą pradėjo asistentas, vietoj to siūloma **Atverti pokalbį**.

## Neprieinami vykdymai

Po 30 dienų pašalintas, niekada neegzistavęs arba komandai, kurios žiūrintysis nemato, priklausantis vykdymas atveria tą patį neutralų puslapį: **Šis vykdymas neprieinamas. Vykdymai saugomi 30 dienų.** su nuoroda **Grįžti į vykdymus**. Atsakymas visais atvejais tas pats, todėl nieko neatskleidžia apie kitos komandos vykdymus. Jei nuskaityti nepavyksta dėl kitos priežasties, parodomas sakinys ir **Įkelti iš naujo**, kuris tik nuskaito dar kartą.
