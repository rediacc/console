---
title: "Atitiktis CCPA"
description: "Kaip savo serveriuose diegiamas Rediacc modelis atitinka Kalifornijos vartotojų privatumo akto reikalavimus dėl vartotojų duomenų apsaugos."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: lt
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Kalifornijos vartotojų privatumo aktas (CCPA) yra valstijos įstatymas, suteikiantis Kalifornijos vartotojams teises į savo asmeninę informaciją, įskaitant teisę žinoti, kokie duomenys renkami, teisę juos ištrinti ir teisę atsisakyti jų pardavimo.

Šaltinis: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Vartotojų teisių atitikmenys

CCPA daugiausia dėmesio skiria vartotojų teisėms, susijusioms su asmenine informacija. Rediacc yra jūsų infrastruktūroje diegiamas, savo serveriuose veikiantis įrankis, o ne trečiosios šalies paslauga, renkanti ar parduodanti vartotojų duomenis. Toliau lentelėje parodyta, kaip CCPA teisės susijusios su tuo, kaip Rediacc padeda jūsų organizacijai laikytis reikalavimų.

| CCPA teisė | Reikalavimas | Rediacc galimybė |
|-----------|-------------|-------------------|
| Teisė žinoti (1798.100) | Atskleisti renkamų duomenų kategorijas ir tikslus | Audito žurnaluose fiksuojamos visos duomenų operacijos. Rediacc veikia jūsų serveriuose, todėl jūsų organizacija visiškai mato, kokie duomenys yra kiekvienoje saugykloje. |
| Teisė ištrinti (1798.105) | Paprašius ištrinti vartotojo asmeninę informaciją | `rdc repo delete` sustabdo programą ir ne anksčiau kaip po 7 dienų pašalina jos šifruotą tomą. Kad jis būtų ištrintas be šio laukimo, žmogus prie terminalo prideda `--now`. Ištrinta atšaka pašalinama iš karto. Skyriuje [Ištrynimas](/lt/docs/legal-gdpr#erasure) įvardytos kopijos, kurios lieka, kol jomis nepasirūpinama. |
| Teisė atsisakyti (1798.120) | Neparduoti asmeninės informacijos ir ja nesidalyti | Saugyklos duomenys lieka kliento serveriuose. Rediacc juos gauna tik kaip šifruotas atsargines kopijas, jei klientas naudoja Rediacc debesijos atsarginių kopijų duomenų saugyklą, ir kaip tai, ką perskaito debesijos komandų paslauga ir DI pokalbis, jei klientas jais naudojasi. Rediacc neparduoda asmeninės informacijos. Konfigūracijų duomenų saugykla šifruojama kliento pusėje, todėl jos serveris negali jos perskaityti. |
| Duomenų saugumas (1798.150) | Įgyvendinti pagrįstas saugumo priemones | Kiekvienos saugyklos AES-256 šifravimas saugant, tinklo izoliacija, prieiga tik per SSH, izoliuoti Docker demonai, audito žurnalai. Konfigūracijų duomenų saugykla šifruojama kliento pusėje. |

## Paslaugų teikėjo statusas

Rediacc neturi prieigos prie vartotojų duomenų kliento saugyklose, išskyrus tai, ką [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis perskaito, kai klientas jais naudojasi. Rediacc kliento infrastruktūroje valdo kliento IT komanda. Bendrovė Rediacc gauna paskyros duomenis, licencijų duomenis ir telemetriją, kaip nurodyta [privatumo politikoje](/lt/privacy-policy), taip pat šifruotas konfigūracijas ir atsargines kopijas, jei klientas naudoja Rediacc debesijos duomenų saugyklą. Ką tai reiškia:

- Be debesijos komandų paslaugos ir DI pokalbio Rediacc netvarko saugyklų duomenų kliento įrenginiuose
- Debesijos paslaugoms, pavyzdžiui, konfigūracijų ir atsarginių kopijų duomenų saugyklai, debesijos komandų paslaugai ir DI pokalbiui, taikoma [Duomenų tvarkymo sutartis](/lt/data-processing-agreement)
- Jūsų CCPA pareigos yra tarp jūsų organizacijos ir jūsų vartotojų

## Duomenų inventorizacija

Kiekviena Rediacc saugykla yra atskiras šifruotas duomenų vienetas su unikaliu GUID. Galite tiksliai suskaičiuoti, kokie duomenys kur yra:

- `rdc machine status <machine> --repositories` išvardija visas įrenginio saugyklas su dydžiu ir prijungimo būsena
- Kiekviena saugykla izoliuota failų sistemos, tinklo ir konteinerių lygmeniu
- Atšakų ryšiai sekami, todėl galite nustatyti visas duomenų rinkinio kopijas

CCPA reikalauja žinoti, kokie duomenys kur laikomi (data mapping). Rediacc saugyklų modelis tai užtikrina: kiekvienas duomenų rinkinys turi vieną GUID, rinkinius galima išvardyti pagal įrenginį, o atšakų kilmė sekama.
