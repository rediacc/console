---
title: "Atitiktis PCI DSS"
description: "Kaip Rediacc šifravimas, atskirų saugyklų izoliacija ir audito žurnalas atitinka PCI DSS reikalavimus."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: lt
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 taikomas visoms organizacijoms, kurios saugo, apdoroja ar perduoda mokėjimo kortelių turėtojų duomenis. Šaltinis: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc yra infrastruktūros įrankis, o ne PCI sertifikuota paslauga. Saugyklų izoliacija ir šifravimas gali susiaurinti sistemų, kuriose yra kortelių turėtojų duomenų, ratą. Aprėptį nustato, įrodymus renka ir vertinimą atlieka pati organizacija su savo vertintoju.

## Reikalavimų atitiktis

| Reikalavimas | Rediacc galimybė |
|-------------|--------------------|
| Req 1, tinklo saugumo priemonės | Kiekviena saugykla veikia savo Docker demone ir tinkle, o skirtingų saugyklų konteineriai tarpusavyje nebendrauja. |
| Req 2, saugios konfigūracijos | Rediaccfile gyvavimo ciklo kabliai leidžia konfigūraciją atkartoti. Šifravimo raktai yra atsitiktiniai. |
| Req 3, saugomų kortelių sąskaitų duomenų apsauga | Kiekviena saugykla diske saugoma užšifruota savo raktu. |
| Req 4, perduodamų duomenų apsauga | Nuotolinės operacijos vykdomos per SSH, o darant atsargines kopijas perduodami užšifruoti tomai. |
| Req 6, saugus programų kūrimas | Atšaka suteikia bandomąją aplinką be ryšio su gamybine aplinka. Atšakoje vis tiek yra gamybiniai duomenys, todėl juos nuasmeninkite arba laikykite, kad ji įeina į aprėptį. |
| Req 7, prieigos ribojimas | Prieiga prie vienos saugyklos nesuteikia prieigos prie kitos. Autentifikavimas SSH raktais. |
| Req 8, tapatybės nustatymas ir autentifikavimas | SSH raktai, API žetonai su apribotomis teisėmis ir susiejimu su IP adresu, pasirenkamas dviejų veiksnių autentifikavimas. |
| Req 9, fizinė prieiga | Įrenginius valdo klientas. Užšifruotų tomų be raktų perskaityti neįmanoma. |
| Req 10, registravimas ir stebėjimas | Audito žurnale registruojami autentifikavimo, API žetonų, konfigūracijų duomenų saugyklos, licencijavimo ir įrenginių veiksmai. Juos galima filtruoti pagal naudotoją, komandą, tipą ir datą bei eksportuoti JSON formatu. |
| Req 12.8, trečiųjų šalių paslaugų teikėjai | Rediacc saugyklų duomenų netvarko, išskyrus debesijos atsargines kopijas, kurias ji saugo užšifruotas, ir tai, ką [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis perskaito, kai organizacija jais naudojasi. |

## Tinklo segmentavimas

Izoliacija yra numatytoji kiekvienos saugyklos savybė, o ne ugniasienės taisyklių rinkinys, kurį reikia prižiūrėti. Mokėjimus apdorojanti saugykla turi savo Docker demoną ir tinklą, atskirtus nuo kitų programų tame pačiame įrenginyje.

Ar šis segmentavimas atitinka Req 1 konkrečiai kortelių turėtojų duomenų aplinkai, sprendžia vertintojas. Pagrindinio kompiuterio priemonės, paties įrenginio ugniasienė ir prieiga prie įrenginio yra už saugyklos ribų.

## Aprėptis

Valdant savo serveriuose aprėptį galima sumažinti šiais būdais:

- Kortelių turėtojų duomenų sraute per Rediacc nėra debesijos paslaugų teikėjo.
- Šifravimo raktai laikomi kliento konfigūracijoje.
- Fizinį saugumą užtikrina klientas.

Rediacc paskyrų paslauga tvarko paskyrų ir licencijavimo duomenis, o ne saugyklų turinį. Kortelių turėtojų duomenų nerašykite į konfigūracijų duomenų saugyklos įrašus, saugyklų pavadinimus ir žymas.

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Architektūra](/lt/docs/architecture)
- [Paskyros saugumas ir API](/lt/docs/account-security)
