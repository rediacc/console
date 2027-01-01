---
title: "Atitiktis BDAR"
description: "Kaip savo serveriuose diegiama Rediacc architektūra atitinka BDAR duomenų apsaugos ir privatumo reikalavimus."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: lt
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Bendrasis duomenų apsaugos reglamentas (BDAR) nustato, kaip renkami, tvarkomi ir saugomi ES esančių asmenų asmens duomenys. Visas tekstas: [Reglamentas (ES) 2016/679](https://gdpr-info.eu/).

Rediacc diegiama kliento serveriuose, todėl saugyklų duomenys lieka jo įrenginiuose, o klientas sprendžia, kas juose yra. Šiame puslapyje atitinkami straipsniai susiejami su produkto veikimu. Teisinė atsakomybė lieka duomenų valdytojui.

## Straipsnių atitikmenys

| Straipsnis | Reikalavimas | Rediacc galimybė |
|---------|-------------|--------------------|
| [5 str.](https://gdpr-info.eu/art-5-gdpr/), principai | Duomenų kiekio mažinimas, vientisumas, konfidencialumas | Atšakos kuriamos tame pačiame įrenginyje neperduodant duomenų tinklu. Kiekviena saugykla ramybės būsenoje šifruojama savo raktu. |
| [17 str.](https://gdpr-info.eu/art-17-gdpr/), ištrynimas | Paprašius ištrinti asmens duomenis | `rdc repo delete` sustabdo programą, o jos įrenginys pašalina diską ne anksčiau kaip po 7 dienų arba iš karto, kai žmogus prideda `--now`. Žr. skyrių „Ištrynimas“ toliau. |
| [25 str.](https://gdpr-info.eu/art-25-gdpr/), pritaikytoji duomenų apsauga | Privatumas pagal numatytuosius nustatymus | Šifravimas visada įjungtas. Saugyklos izoliuotos viena nuo kitos. Konfigūracijų duomenų saugykla šifruojama kliento pusėje. |
| [28 str.](https://gdpr-info.eu/art-28-gdpr/), duomenų tvarkytojas | Trečiųjų šalių atliekamas tvarkymas | Atšakos ir klonai lieka kliento įrenginiuose. Atsarginės kopijos siunčiamos į kliento pasirinktas paskirties vietas; Rediacc debesijos duomenų saugykla veikia JAV įmonės Cloudflare infrastruktūroje ir gauna jas užšifruotas. To, ką perskaito debesijos komandų paslauga ir DI pokalbis, tvarkytojas yra Rediacc. |
| [30 str.](https://gdpr-info.eu/art-30-gdpr/), įrašai | Duomenų tvarkymo veiklos įrašai | Audito žurnalas apima autentifikavimą, API žetonus, konfigūracijų duomenų saugyklos operacijas, licencijavimą ir įrenginių operacijas; iš portalo veiklos puslapio jį galima eksportuoti JSON formatu. |
| [32 str.](https://gdpr-info.eu/art-32-gdpr/), saugumas | Tinkamos techninės priemonės | Šifravimas ramybės būsenoje, saugyklų izoliavimas, prieiga prie įrenginių tik per SSH, apibrėžtos apimties API žetonai ir pasirenkamas dviejų veiksnių autentifikavimas. |
| [33 str.](https://gdpr-info.eu/art-33-gdpr/), pranešimas apie pažeidimą | Pranešimas per 72 valandas | Incidento laikmačiai skaičiuoja 72 valandas nuo sužinojimo, o etapinėse ataskaitose laukai susieti su 33 straipsnio 3 dalimi. |

## Ištrynimas

Prašymas paprastai susijęs su vienu asmeniu. Ištrinkite to asmens įrašus pačioje programoje. Anksčiau padarytose kopijose jie vis dar yra: atšakose, atsarginėse kopijose ir toliau išvardytuose diskuose.

`rdc repo delete` sustabdo programą, o jos įrenginys šifruotą tomą saugo bent 7 dienas, kad klaidą būtų galima atšaukti. Kad programa būtų ištrinta be šio laukimo, žmogus prie terminalo įvykdo `rdc repo delete <repo>@<machine> --now`. Ta pati komanda nutraukia jau ištrintos programos laukimą. Atšakos tomas pašalinamas iš karto.

Šie dalykai lieka ir pašalinus tomą, jei jais nepasirūpinama:

- **Debesijos atsarginės kopijos** baigia galioti praėjus tam tikram laikui po ištrynimo, jei tai patvirtino žmogus. Ištrynus be tokio patvirtinimo, pavyzdžiui, kai tai padaro skriptas ar DI, jos lieka, kol jas su `rdc backup purge` ištrina žmogus. Kad jos būtų ištrintos anksčiau, žmogus prideda `--now --purge-backups`: trynimas prasideda, kai baigiasi paskyrai taikomas [trynimo atidėjimas](/lt/docs/backup-restore-retention#delayed-destruction), pagal numatytuosius nustatymus po 7 dienų. Kai atidėjimas yra 0, trynimas prasideda iš karto.
- **Konfigūracijos įrašai.** Ištrintos programos ar atšakos konfigūracijos įrašas su disko raktu, atveriančiu jos atsargines kopijas, lieka, kol negrįžtamai nepašalinamas, pavyzdžiui, su `rdc repo admin archive purge <name>`. Po `--now` komanda parodo, kaip ištrinti ir raktą.
- **Seni diskai po perkėlimo.** `rdc repo migrate` palieka seną diską sename įrenginyje bent 7 dienas, o su `--keep-source` tol, kol jį ištrina žmogus. `rdc repo deleted list` parodo kiekvieną saugomą diską ir anksčiausią jo pašalinimo laiką.
- **Į šalį atidėtos kopijos.** Kopija, kurią siuntimas ar atsisiuntimas [atidėjo į šalį](/lt/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), lieka tol, kol ją ištrina žmogus.

Kopijas kituose įrenginiuose, atsargines kopijas kitose paskirties vietose ir eksportuotus failus turi pašalinti pats klientas.

## Pranešimas apie pažeidimą

Mokamuose planuose funkcija Incident Response, paskelbus incidentą, paleidžia 24 valandų ir 72 valandų laikmačius. Galutinės ataskaitos mėnuo skaičiuojamas nuo pranešimo. Pasirinktų saugyklų tinklo srautų įrašai planuojami ir Rediacc debesijoje laikomose paskyrose dar neprieinami. Jie rodo duomenų kiekį ir paskirtį, bet ne turinį. Ar apie pažeidimą reikia pranešti ir kas pateikiama, sprendžia duomenų valdytojas. Žr. [Incidentų ataskaitos](/lt/docs/incident-reports).

## Ne gamybinės kopijos

Gamybinės aplinkos atšakoje yra gamybiniai duomenys. Po atšakos sukūrimo Rediaccfile funkcija `up()` gali paleisti valymo scenarijus, pavyzdžiui, pašalinti asmens duomenis iš duomenų bazių ir žetonus iš seansų, kad kūrimo kopijose liktų struktūra be tapatybių. Rediacc tokių scenarijų automatiškai nepaleidžia; juos rengia pats klientas.

## Duomenų valdytojas ir tvarkytojas

Saugyklų duomenų atžvilgiu klientas yra ir valdytojas, ir tvarkytojas. To, ką [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis perskaito iš saugyklų, tvarkytojas yra Rediacc. Jei organizacija yra priėmusi tekstą apie Rediacc AI, į pokalbį kaip Rediacc pagalbinis duomenų tvarkytojas atsako Anthropic Ireland, Limited, o Cloudflare, Inc. jį perduoda. Rediacc valdo paskyrų paslaugą, kuri tvarko paskyros duomenis, pavyzdžiui, narių el. pašto adresus, licencijavimo įrašus ir audito įvykius, ir laiko konfigūracijas bei debesijos atsargines kopijas, užšifruotas kliento turimais raktais. Ši paslauga veikia JAV įmonės Cloudflare infrastruktūroje, nebent klientas ją paleidžia savo serveryje. Regiono pasirinkimas yra galutinis: žr. [Duomenų regionai](/lt/docs/data-regions).

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Duomenų suverenitetas](/lt/docs/legal-data-sovereignty)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
