---
title: "DORA paslaugų teikėjo informacijos lapas"
description: "Teikėjo duomenys, kuriuos finansų subjektas perkelia į savo DORA informacijos registrą: juridinė tapatybė, paslaugos, duomenų buvimo vietos, subrangovai, įspėjimo terminai ir taikytina teisė."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: lt
sourceHash: "2e99d5a345f79c07"
---

Šiame lape pateikiama tai, ką finansų subjektas pagal [Reglamentą (ES) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) paprastai perkelia į savo informacijos registrą apie trečiąją šalį, IRT paslaugų teikėją (Įgyvendinimo reglamentas (ES) 2024/2956, šablonai B_02.02, B_05.01 ir B_05.02). Jame nurodoma, ką Rediacc teikia šiandien. Suplanuoti ir dar neįgyvendinti dalykai pažymėti kaip suplanuoti. Paslaugos klasifikavimas, svarbos vertinimas ir pats registras lieka finansų subjekto atsakomybe. Kaip tai susiję su reglamentų reikalavimais, žr. puslapyje [NIS2 ir DORA](/lt/docs/legal-nis2-dora).

## Teikėjo tapatybė

| Laukas | Reikšmė |
|---|---|
| Juridinis pavadinimas | {{legalName}} |
| Registracijos šalis | Estija |
| Registras | {{registerName}} |
| Įmonės kodas | {{registryCode}} |
| EUID | Turi būti patvirtintas pagal Estijos verslo registro išrašą; pateikiamas paprašius |
| PVM mokėtojo kodas | {{vatNumber}} |
| Registruotos buveinės adresas | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estija |
| LEI | Neturima |

## Paslaugos ir duomenų buvimo vietos

### Paslaugos ir registro tipai

| Paslauga | Kas tai | Paslaugos tipas registre |
|---|---|---|
| Debesijoje teikiama paskyrų paslauga | Paskyros portalas ir API adresu `<region>.rediacc.cloud`: prisijungimas, organizacijos, prenumeratos, licencijų išdavimas, šifruotų konfigūracijų duomenų saugykla, Rediacc debesijos atsarginių kopijų duomenų saugykla, incidentų įrašai, debesijos komandų paslauga ir DI asistentas. | S19, debesijos paslauga |
| Savo serveriuose diegiama programinė įranga | `rdc` CLI ir Rediacc agentas serveryje, kuriuos finansų subjektas naudoja savo įrenginiuose. Saugyklų duomenys lieka tuose įrenginiuose. | S13 (programinės įrangos licencija) kartu su S03 (IRT projektų valdymas ir pagalba), kai perkama pagalba |

Kurios eilutės taikomos, priklauso nuo to, ką naudoja finansų subjektas. Registro tipai yra siūlomas priskyrimas. Galutinį pasirinkimą subjektas priima pagal savo registro taisykles.

### Diegimo savo serveriuose galimybė

Saugyklos, jų Docker demonai ir duomenys veikia įrenginiuose, kuriuos valdo finansų subjektas, o `rdc` juos pasiekia per SSH. Veikiančių saugyklų duomenis Rediacc tvarko tik tada, kai subjektas naudojasi [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) arba DI asistentu. Rediacc debesijos atsarginės kopijos, kai jos naudojamos, Rediacc saugomos užšifruotos raktais, kuriuos turi klientas. Debesijoje teikiamos paskyrų paslaugos naudojimas licencijų, konfigūracijos ir atsarginių kopijų funkcijoms lieka neprivalomas. Žr. [Architektūra](/lt/docs/architecture) ir [Duomenų suverenitetas](/lt/docs/legal-data-sovereignty).

### Duomenų buvimo vietos

Paskyra yra viename regione ir ten lieka. Regionas pasirenkamas registruojantis, ir vėliau jo pakeisti negalima.

| Regionas | Domenas | Vieta | Buvimo vietos garantija |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Europos Sąjunga | Konfigūracijos, debesijos atsarginių kopijų ir audito failų duomenų saugykla ES jurisdikcijoje, tai užtikrina Cloudflare. Duomenų bazės vieta yra tik vietos nuoroda (location hint). |
| Jungtinės Amerikos Valstijos | `us.rediacc.cloud` | Šiaurės Amerikos rytai | Vietos nuorodos, pagal galimybes |
| Azijos ir Ramiojo vandenyno regionas | `asia.rediacc.cloud` | Azijos ir Ramiojo vandenyno regionas | Vietos nuorodos, pagal galimybes |

Vietos yra Cloudflare regionai, o ne konkretūs įvardyti duomenų centrai. Azijos ir Ramiojo vandenyno regiono operaciniai el. laiškai siunčiami iš ES galinio taško. Daugiau informacijos puslapyje [Duomenų regionai](/lt/docs/data-regions).

## Subrangovai ir įspėjimo terminai

### Subrangovai

Sąrašas atitinka [Duomenų tvarkymo sutarties](/lt/data-processing-agreement) 7 skyrių. Visi įrašai yra tiesioginiai Rediacc subrangovai (1 lygis grandinėje). Duomenų tvarkymo sutartyje gilesni lygiai nenurodomi.

| Subrangovas | Šalis | Lygis | Funkcija |
|---|---|---|---|
| Cloudflare, Inc. | Jungtinės Amerikos Valstijos; pasaulinis tinklas | 1 | Paskyros portalo ir API priegloba (Workers), paskyrų duomenų bazė (D1), Rediacc debesijos atsarginių kopijų duomenų saugykla ir objektų duomenų saugykla (R2), turinio pristatymas, DNS, formų apsauga nuo robotų (Turnstile), debesijos komandų paslaugos ir DI asistento konteineriai bei veiklos ataskaitų saugojimas (Analytics Engine). Tik jei klientas yra priėmęs tekstą apie Rediacc AI: pokalbio perdavimas Anthropic (AI Gateway) ir šių užklausų žurnalas be klausimų ir atsakymų |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | AWS regionas, aptarnaujantis paskyros regioną | 1 | Operacinių el. laiškų, pavyzdžiui, prisijungimo nuorodų, pranešimų ir sąskaitų faktūrų, pristatymas |
| Hostinger | Europos Sąjunga (virtualieji serveriai) | 1 | Telemetrijos ir stebėjimo galinis taškas, priimantis telemetrijos duomenis ir paslaugų žurnalus |
| Anthropic Ireland, Limited | Airija; tvarkymas Jungtinėse Valstijose, Europoje, Azijoje ir Australijoje, saugojimas Jungtinėse Valstijose; saugos patikrų, pagalbos ir saugumo incidentų tikslais taip pat kitose šalyse, kuriose veikia Anthropic ar jos grupė | 1 | Tik jei klientas yra priėmęs tekstą apie Rediacc AI: atsakymas į pokalbį DI modeliu |

Modelio tiekėjas, kurį klientas prijungia prie DI asistento ar prie savo DI agento, nėra subrangovas, nes klientas pats jį pasirenka ir su juo yra sudaręs sutartį. Rediacc AI tiekėjai yra subrangovai, nes Rediacc juos pasirenka ir su jais yra sudariusi sutartį.

### Įspėjimo terminai

| Įvykis | Terminas |
|---|---|
| Subrangovo pridėjimas ar pakeitimas | Ne vėliau kaip likus 30 dienų iki pakeitimo, atnaujinant Duomenų tvarkymo sutartį ir pranešant paskyros el. paštu. Pagrįstas prieštaravimas per šį terminą gali lemti paveiktų paslaugų nutraukimą ir iš anksto sumokėtų sumų grąžinimą. Rediacc AI atveju savininkas ar administratorius leidžia pasitelkti dvi tekste apie jį nurodytas įmones tą tekstą priimdamas, ir jos gali dirbti nuo tos akimirkos. |
| Esminis Paslaugų teikimo sąlygų pakeitimas | Ne vėliau kaip likus 30 dienų iki įsigaliojimo |
| Kainos pakeitimas | Ne vėliau kaip likus 30 dienų (mėnesinis mokėjimas) arba 60 dienų (metinis) iki atsiskaitymo laikotarpio, kuriam ji taikoma |
| Esminio pažeidimo pašalinimas prieš nutraukiant sutartį | 30 dienų nuo pranešimo tekstine forma |
| Paskyros duomenų eksportas nutraukus sutartį | Per 30 dienų, po to ištrinama iš veikiančių sistemų |
| Saugumo incidentas Rediacc | Ankstyvasis įspėjimas per 24 valandas ir pranešimas per 72 valandas, abu skaičiuojant nuo tada, kai Rediacc sužinojo, o galutinė ataskaita per vieną mėnesį nuo pranešimo. Žr. [Reagavimas į saugumo incidentus](/lt/docs/security-incident-response). |

Suplanuotas, bet dar neįgyvendintas pirmasis pranešimas pagal galimybes per 4 valandas nuo tada, kai Rediacc sužinojo, organizacijoms su DORA profiliu. Jis bus siunčiamas pagal galimybes ir negarantuojamas, kol neatsiras įvardytas pavaduojantis asmuo ir antras skubaus iškvietimo kelias. Kol tai neįgyvendinta, kiekvienai organizacijai taikomas 24 valandų ankstyvasis įspėjimas.

## Taikytina teisė

Paslaugų teikimo sąlygoms taikoma Estijos Respublikos teisė. Atsižvelgiant į Sąlygų nuostatas dėl ginčų, išimtinę jurisdikciją turi Harju apygardos teismas (Harju Maakohus) Taline. Arbitražo skyrius taikomas tik klientams, kurių pagrindinė verslo vieta yra Jungtinėse Amerikos Valstijose.

## Pranešimai apie incidentus ir kontaktai

### Kontaktas dėl incidentų

| Paskirtis | Kontaktas |
|---|---|
| Saugumo incidentai ir pranešimai apie pažeidžiamumus | [security@rediacc.com](mailto:security@rediacc.com) |
| Klausimai dėl sutarties, duomenų apsaugos ir subrangovų | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc pranešimai apie incidentus paveiktos organizacijos savininkus, administratorius ir saugumo kontaktą pasiekia portale ir el. paštu. Atskiras DORA kontaktinis adresas kiekvienai organizacijai yra suplanuotas, bet dar neįgyvendintas.

### Suplanuota ir dar neįgyvendinta

- Pirmasis pranešimas pagal galimybes per 4 valandas nuo tada, kai sužinota, organizacijoms su DORA profiliu.
- Organizacijos DORA kontaktinis adresas kaip pranešimų apie incidentus gavėjas.
- DORA incidentų ataskaitų juodraščiai pagal Komisijos šablonus, skirti finansų subjekto ataskaitoms teikti.
- Rediacc identifikavimo blokas (juridinis pavadinimas, įmonės kodas, EUID, LEI, kai turimas), spausdinamas kiekviename pranešime apie incidentą.

### Kas lieka finansų subjektui

- Informacijos registras ir jo svarbos vertinimas.
- Incidentų klasifikavimas ir sprendimas, ką pateikti kompetentingai institucijai.
- Šiame lape neaprašytos sutarties sąlygos, testavimo programa ir informacija apie valdymo organą.
