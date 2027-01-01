---
title: DI žiniatinklio portale
description: "DI pokalbis portale: ką jis gali, kada prieš ką nors keisdamas paklausia ir kada ne, DI tiekėjai, naudojimas ir kreditai."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: lt
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Žiniatinklio portale yra trys DI puslapiai: asistento pokalbis, tiekėjų sąrašas, kuriuo pokalbis naudojasi, ir puslapis, rodantis modelių naudojimą bei Rediacc AI kreditų likutį. Pokalbis savo DI profilį skaito iš užšifruotos konfigūracijos, todėl, kol konfigūracija užrakinta, siųsti negalima ([Konfigūracijų duomenų saugykla](/lt/docs/config-storage)).

**Ar pokalbis ką nors keičia neklausdamas?** Kai ką, taip. Prieš kai kuriuos veiksmus jis paklausia, o kitus pakeitimus atlieka neklausdamas, pavyzdžiui, atsargines momentines kopijas, atšakas ir pakeitimus atšakoje. Taisyklės pateiktos skyriuje [Asistento pokalbis](#assistant-chat).

## Asistento pokalbis

Puslapyje **/account/console/ai** kalbatės su modeliu, kuris gali skaityti ir valdyti organizacijos infrastruktūrą tomis pačiomis komandomis kaip ir [žiniatinklio konsolė](/lt/docs/web-console). Jis atsako į klausimus, pavyzdžiui, kurios saugyklos veikia, kada paskutinį kartą daryta kiekviena atsarginė kopija arba ar kas nors sutriko, ir pagal atsakymą imasi veiksmų.

1. Atverkite pokalbį ir įrašykite klausimą arba nurodymą. **Stabdyti** nutraukia dar siunčiamą atsakymą. [Komandos](#commands-in-the-text-box) įrašomos į tą patį laukelį.
2. Kad nereikėtų įvardyti ištekliaus, atverkite pokalbį iš įrenginio ar saugyklos puslapio: išteklius pridedamas kaip kontekstas.
3. Jei norite, pasirinkite modelį ir pastangų lygį. Abu pagal numatytuosius nustatymus imami iš tiekėjo profilio ir taikomi kitai žinutei.
4. Patikrinkite kiekvieną komandą, kurią pokalbis sulaiko patvirtinimui. Pokalbyje rodoma visa komanda, o patvirtinimas ją įvykdo vieną kartą. Kai kuriems patvirtinimams reikia paliesti prieigos raktą. „Leisti rizikingai“ netaikoma DI siūlomoms komandoms ([Patvirtinimai](/lt/docs/config-storage#approvals)).

DI gali klysti. Prieš kai kuriuos veiksmus jis paklausia, o kiti veiksmai gali būti atliekami neklausiant: jis skaito žurnalus ir failus, daro atsargines momentines kopijas, kuria atšakas ir atšakoje atlieka pakeitimus, kuriuos galima atšaukti. Atšakoje leidžiama komandų apvalkalo komanda gali ištrinti ten esančius failus. Prieš pradėdami turėkite išbandytą atsarginę kopiją.

Redaguota žinutė išlaiko ankstesnę versiją, o versijų rodyklėmis pereinama tarp šakų. Pokalbiai išvardyti pagal paskutinį naudojimą, juos galima prisegti, vėl atverti ir ištrinti. Norint atverti išsaugotą pokalbį, konfigūracija turi būti atrakinta. Žetonų skaitikliai prie atsakymo rodo įvesties ir išvesties žetonus, o kai tiekėjas yra Rediacc AI, kreditų žyma rodo likutį.

## Komandos teksto laukelyje

Pokalbio teksto laukelis priima ne tik žodžius, bet ir komandas. Komanda vykdoma iš karto, ir joks modelis neklausiamas. Tai veikia ir ten, kur nenustatytas joks DI tiekėjas.

1. Įrašykite `rdc` ir tarpą. Laukelis virsta komandų eilute su pasiūlymais. Arba įrašykite `/`, kad atsivertų meniu to, ką gali pokalbis, pavyzdžiui, komandos, receptai, vykdymai, naujas pokalbis ir pagalba. Rašant toliau randama ir atitinkanti komanda.
2. Paspauskite Enter, kad įvykdytumėte eilutę. Komanda, kuriai reikia patvirtinimo, pirmiausia paklausia, kaip ir visur konsolėje. Eilutė, kurioje ko nors trūksta, nevykdoma, o **Pildyti kaip formą** čia pat atveria jos formą.
3. Įklijuokite kelias eilutes, kurių kiekviena prasideda `rdc`, ir gausite vieną sąrašą. Prieš įvykdant pirmąjį žingsnį jame rodomi visi žingsniai ir tai, kas trukdo, o pirmasis nepavykęs žingsnis sustabdo likusius.
4. Tuščiame laukelyje paspauskite rodyklę aukštyn, kad sugrąžintumėte paskutinę komandą.

Žinoma komanda be `rdc` tik pasiūloma kaip komanda. Enter ją nusiunčia asistentui kaip žodžius. **Verčiau paklausti asistento** tą patį padaro su eilute, prasidedančia `rdc`.

**Ar asistentas skaito šias komandas?** Su kita žinute taip: komanda ir iki 4000 jos išvesties simbolių perduodami DI tiekėjui. Tai nurodyta prie kiekvienos komandos, ir vienu paspaudimu ją galima nuslėpti nuo asistento. **Slėpti mano komandas nuo asistento** pokalbio nustatymų meniu tai daro su visomis vieno žmogaus komandomis. Savininkai ir administratoriai tai gali padaryti visiems nariams DI tiekėjų puslapyje.

Komandos, įvykdytos, kai neatvertas joks pokalbis, pateikiamos skiltyje **Mano komandos**. Asistentas jų niekada neskaito.

**Kas dabar vykdoma?** Kol komanda vykdoma, yra nepavykusi ir to dar niekas nematė arba laukia atsakymo, tai rodo mažas ženklas šalia siuntimo mygtuko. Paspaudus jį arba tuščiame laukelyje įrašius `/runs`, virš laukelio atsiveria trumpas sąrašas, iš kurio atveriamas kiekvienas vykdymas. Kituose puslapiuose ženklas yra šalia asistento mygtuko. Visi paskutinių 30 dienų vykdymai pateikiami skiltyje [Vykdymai](/lt/docs/portal-runs).

## Portalo nustatymai pokalbyje

Pokalbis gali padėti ir dėl paties portalo. Jis atsako mygtukais ir kortelėmis, kuriuos nupiešia puslapis, ir niekas neatsidaro ir nepasikeičia, kol nespustelite.

1. **Raskite nustatymą.** Paklauskite, kur yra nustatymas, pavyzdžiui, „Kur pridėti narį?“. Atsakyme yra mygtukas **Parodykite**, kuris atveria puslapį ir trumpam apibrėžia nustatymą rėmeliu. Jei su tam tikru vaidmeniu puslapio atverti negalima, pokalbis pasako, kas gali.
2. **Gaukite saugumo patarimų.** Paklauskite „Kas padėtų mums tapti saugesniems?“. Savininkai ir administratoriai mato ne daugiau kaip tris atvirus [saugumo kontrolinio sąrašo](/lt/docs/organization-security) punktus, prie kiekvieno yra mygtukas į jo puslapį. Šį sąrašą sudaro naršyklė, o DI jo nemato.
3. **Pakeiskite asmeninį nustatymą.** Paprašykite kitos portalo kalbos, tamsios ar šviesios temos arba įjungti ar išjungti iššokančius pranešimus. Kortelė parodo seną ir naują reikšmę. **Keisti** ją nustato, o **Atšaukti** grąžina senąją.
4. **Sugriežtinkite taisyklę.** Savininkai ir administratoriai gali pareikalauti dviejų veiksnių autentifikavimo iš visų arba nustatyti trumpesnį neveiklumo laiką. Kortelė pirmiausia pasako, kam taisyklė turės įtakos, ir kiekvienam pakeitimui reikia prieigos rakto. Sušvelninti taisyklę galima tik jos puslapyje.

Pokalbis nekeičia narių, vaidmenų, planų, mokėjimų, slaptažodžių ar seifo. Jis nurodo puslapį, kuriame žmogus tai padaro. Nerašykite į pokalbį slaptažodžių, raktų ar atkūrimo kodų, nes pokalbis saugomas.

## DI tiekėjai

Sąrašas **/account/console/ai-providers** nustato, kuriuos modelius gali naudoti asistentas. Tiekėjas yra profilis: išankstinis nustatymas (pavyzdžiui, Anthropic arba savas galinis taškas), bazinis URL, modelis, didžiausias išvesties dydis ir, jei norite, numatytasis pastangų lygis. Raktai įrašomi į užšifruotą konfigūraciją, o paskyrų serveris juos saugo tik užšifruotus. Pokalbiui debesijos komandų paslauga savo darbinėje atmintyje atveria tik naudojamo tiekėjo raktą ([ką ji atveria ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Kai komandų paslaugą vykdote patys, Rediacc jų atverti negali.

1. Pasirinkite **Pridėti tiekėją**, užpildykite profilį ir įrašykite. **Redaguoti** pakeičia esamą profilį, o palikus raktą tuščią, išlieka įrašytasis.
2. Pasirinkite **Išbandyti**. Tikras iškvietimas turi panaudoti bandomąjį įrankį ir atsakyti. Rezultate rodoma, ar pavyko, jei ne, kodėl, taip pat HTTP būsena, delsa ir pastebėtos galimybės (srautinis perdavimas, įrankiai).
3. Pasirinkite **Padaryti numatytuoju**, kad asistentas pradėtų nuo šio profilio. **Pašalinti** ištrina jį iš konfigūracijos.

Tiekėjai priskiriami konfigūracijai. Organizacijos tiekėjai galioja kiekvienai komandai, neturinčiai savų, o komandos tiekėjai tai komandai turi pirmenybę. Organizacijos tiekėjus tvarko savininkai ir administratoriai, o komandos tiekėjus tvarko tos komandos administratoriai. Tame pačiame puslapyje esantis modelių politikos blokas riboja, kuriuos modelius gali naudoti nariai.

Su kiekvienu pranešimu asistentas siunčia modeliui portalo kalbą ir rašančio asmens vaidmenį. Savininkas ar administratorius gali įjungti, kad būtų siunčiami ir to asmens vardas bei pavardė, jo naudotojų komandų pavadinimai ir organizacijos pavadinimas. Iš pradžių tai išjungta. Norint tai įjungti, reikia prieigos rakto. El. pašto adresai nepridedami. Modelis gali pakartoti šiuos duomenis atsakyme, o atsakymai išsaugomi kartu su pokalbiu.

## Rediacc AI

Rediacc AI planuojamas Enterprise planui ir dar neprieinamas. Jį naudojant organizacijai nereikia savo tiekėjo rakto. Modelį pasirenka Rediacc, o už užklausas mokama kreditais. Jis bus siūlomas su Enterprise planu šalyse, kurias leidžia modelio tiekėjas.

1. Kai jis bus prieinamas, savininkas ar administratorius atveria **/account/ai-credits** ir organizacijos vardu priima tekstą apie Rediacc AI. Nariai gali tekstą perskaityti.
2. Sutikimą galima atšaukti tame pačiame puslapyje arba el. laišku adresu [contact@rediacc.com](mailto:contact@rediacc.com). Tada Rediacc AI organizacijai nustoja veikti.

Į pokalbį atsako Anthropic Ireland, Limited, o Cloudflare, Inc. jį perduoda. Jos yra Rediacc pagalbiniai duomenų tvarkytojai ir nurodytos [Duomenų tvarkymo sutartyje](/lt/data-processing-agreement). Žinomos paslaptys iš anksto užmaskuojamos; nežinomos paslaptys ir asmens duomenys ne. Mažiau nei šešių simbolių paslaptys užmaskuojamos ne visada. Nenaudokite Rediacc AI su specialių kategorijų asmens duomenimis (pavyzdžiui, sveikatos duomenimis) ar profesine paslaptimi saugoma informacija. [Privatumo politikoje](/lt/privacy-policy) nurodyta, kiek laiko saugomas tekstas ir įrašai.

## DI naudojimas ir kreditai

Puslapis **/account/ai-credits**, paskyros nustatymuose rodomas kaip DI skirtukas, pateikia modelių naudojimą ir Rediacc AI kreditų likutį.

1. Pasirinkite laikotarpį. Jis taikomas visoms lentelėms.
2. Peržiūrėkite naudojimą pagal dieną, modelį ir narį: iškvietimus, nepavykusius iškvietimus, įvesties, išvesties ir podėlio žetonus. Savininkai ir administratoriai mato visus narius, o nariai tik savo duomenis.
3. Pasirinkite **Eksportuoti CSV**, kad atsisiųstumėte laikotarpio duomenis.

Planuose, į kuriuos įeina Rediacc AI, kreditų partijos rodo, kiek suteikta, kada kiekviena baigia galioti ir kokia jos būsena (aktyvi, nebegaliojanti arba grąžinta). Apie mažą likutį įspėjama, o kreditai papildomi per pagalbos tarnybą. Puslapis nurodo, kai Rediacc AI organizacijai išjungtas arba pristabdytas visiems. Čia rodomas ir naudojimas su pačios organizacijos tiekėjų raktais.

## Susiję puslapiai

- [Agentinės operacijos](/lt/docs/agentic-operations)
- [Žiniatinklio konsolė](/lt/docs/web-console)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
