---
title: "Atitiktis HIPAA"
description: "Kaip Rediacc šifravimo ir izoliavimo architektūra atitinka HIPAA apsaugos priemonių reikalavimus sveikatos informacijai."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: lt
sourceHash: "25d5c42c279aecac"
---

Sveikatos draudimo perkeliamumo ir atskaitomybės aktas (HIPAA) nustato JAV standartus, kaip reguliuojami subjektai ir jų verslo partneriai turi užtikrinti saugomos sveikatos informacijos (PHI) apsaugą. Visas tekstas: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc suteikia technines apsaugos priemones. Atitikčiai HIPAA taip pat reikia politikų, rizikos analizės, mokymų ir sutarčių, kurių jokia programinė įranga nesuteikia.

## Techninės apsaugos priemonės

| Reikalavimas | Nuoroda | Rediacc galimybė |
|-------------|-----------|--------------------|
| Prieigos kontrolė | 45 CFR 164.312(a) | Autentifikavimas SSH raktais, apibrėžtos apimties API žetonai, susieti su IP adresais, saugyklų izoliavimas. |
| Audito priemonės | 45 CFR 164.312(b) | Audito žurnalas apima autentifikavimą, API žetonus, konfigūracijų duomenų saugyklos, licencijavimo ir įrenginių operacijas; jį galima peržiūrėti pagal naudotoją ir komandą bei eksportuoti JSON formatu. |
| Vientisumas | 45 CFR 164.312(c) | Atšakos išsaugo pradinių duomenų kopiją prieš pakeitimą. `rdc repo admin validate` patikrina šifruotą saugyklą, jos failų sistemą ir konfigūraciją. |
| Šifravimas | 45 CFR 164.312(a)(2)(iv) | Kiekviena saugykla ramybės būsenoje šifruojama savo raktu. Konfigūracijų duomenų saugykla šifruojama kliento pusėje. |
| Perdavimo saugumas | 45 CFR 164.312(e) | Nuotolinės operacijos vykdomos per SSH, o darant atsargines kopijas perduodami šifruoti tomai. |

## Administracinės ir fizinės apsaugos priemonės

| Reikalavimas | Rediacc galimybė |
|-------------|--------------------|
| Darbuotojų prieiga | Apibrėžtos apimties API žetonai ir komandomis grįsta prieiga; pašalinus iš komandos, žetonai atšaukiami. |
| Saugumo incidentai | Audito žurnale įrašoma, kas atliko kiekvieną jo apimamą operaciją. Mokamų planų srautų įrašai, kurie rodo duomenų kiekį ir paskirtį, bet ne turinį, planuojami ir Rediacc debesijoje laikomose paskyrose dar neprieinami. Speciali HIPAA ataskaita nerengiama. |
| Nenumatytų atvejų planavimas | Šifruotos atsarginės kopijos keliose paskirties vietose su `rdc repo push` ir `rdc repo pull`, taip pat atšakos atkūrimui. |
| Patalpų ir įrangos saugumas | Įrenginius kontroliuoja klientas. Neprijungta saugykla yra šifruotas tomas, kurio be prisijungimo duomenų perskaityti neįmanoma. |

## Verslo partnerių sutartys

Rediacc programinė įranga veikia kliento infrastruktūroje. Saugyklų duomenys per Rediacc sistemas neperduodami, išskyrus Rediacc debesijoje laikomas atsargines kopijas, užšifruotas kliento turimais raktais, ir tai, ką [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis perskaito, kai klientas jais naudojasi. Pati Rediacc BAA (verslo partnerio sutarties) nesiūlo. Rediacc AI negalima naudoti su sveikatos duomenimis. BAA (verslo partnerio sutarties) paprastai reikia su infrastruktūros teikėju, pavyzdžiui, debesijos ar serverių kolokacijos paslaugų teikėju.

Pasirenkama konfigūracijų duomenų saugykla sinchronizuoja kliento pusėje užšifruotas konfigūracijas per Rediacc paskyrų serverį, kuris negali jų iššifruoti. Ar Rediacc paskyrų paslaugai reikia BAA, priklauso nuo to, ką organizacija joje saugo. Neįrašykite PHI į konfigūracijos įrašus, saugyklų pavadinimus ir žymas ir pasitarkite su teisininku.

## Kūrimo kopijos

Saugyklos su PHI atšakoje taip pat yra PHI. Po atšakos sukūrimo Rediaccfile funkcijos `up()` gali paleisti pačios organizacijos scenarijus, pašalinančius PHI ir žetonus. Rediacc pati duomenų nenuasmenina, todėl prieš programuotojams naudojant kopiją patikrinkite rezultatą.

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Saugumo modelis](/lt/docs/security-model)
