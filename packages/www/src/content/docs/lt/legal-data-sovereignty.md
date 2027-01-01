---
title: "Duomenų suverenitetas"
description: "Kaip Rediacc architektūra savo serveriuose padeda laikytis duomenų buvimo vietos ir suvereniteto reikalavimų įvairiose pasaulio jurisdikcijose."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: lt
sourceHash: "3326dac0ddf1fdf6"
---

Daugelis šalių reikalauja, kad asmens duomenys būtų saugomi ir tvarkomi šalies viduje, arba riboja jų perdavimą į užsienį. Rediacc saugyklų duomenys lieka kliento pasirinktuose įrenginiuose, todėl įrenginius laikant reikiamoje jurisdikcijoje ten lieka ir duomenys. Atšakos kuriamos tame pačiame įrenginyje, o atsarginės kopijos siunčiamos į Rediacc debesijos duomenų saugyklą arba į kliento sukonfigūruotas paskirties vietas.

Šiame puslapyje išvardyti susiję įstatymai. Ar konkretus diegimas atitinka įstatymą, priklauso nuo to, kur yra įrenginiai ir atsarginių kopijų paskirties vietos, o tai sprendžia klientas.

## Ką keičia diegimas savo serveriuose

| Savybė | Debesijos SaaS | Rediacc savo serveriuose |
|----------|-------------|---------------------|
| Saugyklų duomenų buvimo vieta | Teikėjo duomenų centrai | Kliento įrenginiai |
| Saugyklų duomenų perdavimas per sienas | Priklauso nuo teikėjo | Veikiančios sistemos duomenys neperduodami, išskyrus tai, ką perskaito [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis. Naudojant Rediacc AI, pokalbiai keliauja į Anthropic, kuri gali juos tvarkyti Jungtinėse Valstijose, Europoje, Azijoje ir Australijoje, o duomenis saugo Jungtinėse Valstijose. Atsarginės kopijos siunčiamos į paskyros regioną arba į kliento pasirinktą paskirties vietą |
| Šifravimo prisijungimo duomenys | Dažnai tvarkomi teikėjo | Laikomi kliento konfigūracijoje |
| Bandomosios kopijos | Gali išeiti iš kliento kontrolės | Atšaka tame pačiame įrenginyje |

## Kas laikoma ne pas klientą

Rediacc paskyrų paslaugą (portalą, licencijavimą, audito žurnalą, pasirenkamą konfigūracijų duomenų saugyklą) Rediacc teikia savo debesijoje registruojantis pasirinktame regione. Joje laikomi paskyros duomenys, šifruoti konfigūracijų duomenų blokai ir, kai naudojama Rediacc debesijos atsarginių kopijų duomenų saugykla, šifruotos atsarginės kopijos. Juose esančių saugyklų duomenų ji perskaityti negali. [Debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis yra kitokie: dirbdami jie skaitomu pavidalu tvarko komandas, jų išvestį ir tai, ką perskaito. Kur laikomas kiekvienas duomenų tipas ir kurie išdėstymai garantuojami, o kurie vykdomi pagal galimybes, žr. [Duomenų regionai](/lt/docs/data-regions).

Paslauga veikia JAV įmonės Cloudflare infrastruktūroje, nebent klientas ją paleidžia savo serveryje. EU regione konfigūracijos, debesijos atsarginės kopijos ir audito failai laikomi ES. Konfigūracijos ir atsarginės kopijos šifruojamos kliento turimais raktais; paskyros duomenys Cloudflare yra skaitomi. Kiekvienas planas su paskyra gali vietoj to paskyrų paslaugą paleisti savo serveryje: žr. [Diegimas savo serveriuose](/lt/docs/on-premise). Tokiam serveriui reikia Rediacc pasirašyto sertifikato. Sertifikatui nustojus galioti, įrenginiai iš šio serverio nebepriima naujų ar pratęstų licencijų. Saugyklų kopijavimas ir perkėlimas taip pat laukia, kol sertifikatas bus pratęstas. Veikiančios programos veikia toliau.

## Jurisdikcijos

Kiekviename įraše nurodytas įstatymas ir taisyklės, kurią padeda įgyvendinti diegimas savo serveriuose, pobūdis. Prieš remdamiesi patikrinkite galiojantį tekstą.

| Jurisdikcija | Įstatymas | Aktuali taisyklė |
|--------------|-----|---------------|
| Europos Sąjunga | [BDAR](https://gdpr-info.eu/) | Perdavimui už ES/EEE ribų reikia perdavimo mechanizmo. Žr. [Atitiktis BDAR](/lt/docs/legal-gdpr). |
| Kinija | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Perdavimui per sienas gali reikėti saugumo vertinimo. |
| Brazilija | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Saugumo priemonės ir riboti tarptautiniai perdavimai. |
| Indija | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Vyriausybė gali apriboti perdavimą į jos įvardytas šalis. |
| Turkija | [KVKK](https://kvkk.gov.tr/en/) | Tarptautiniai perdavimai ribojami. |
| Pietų Korėja | [PIPA](https://www.pipc.go.kr/eng/index.do) | Asmens duomenų šifravimas saugant ir perduodant. |
| Japonija | [APPI](https://www.ppc.go.jp/en/legal/) | Perduodant reikia tinkamos apsaugos pas gavėją. |
| Australija | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 dėl atskleidimo užsienyje ir APP 11 dėl saugumo. |
| Jungtiniai Arabų Emyratai | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Saugumo priemonės ir riboti perdavimai. |
| Saudo Arabija | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Perdavimo apribojimai ir duomenų laikymo šalyje lūkesčiai. |
| Singapūras | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Pagrįstas saugumas ir perdavimo ribos. |
| Rusija | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Rusijos piliečių asmens duomenys laikomi Rusijoje esančiuose serveriuose. |

Įstatymams, reikalaujantiems šifravimo ar saugumo priemonių, Rediacc pateikia tokias technines priemones: atskirą kiekvienos saugyklos duomenų šifravimą diske ir kiekvienos saugyklos izoliaciją.

## Kaip išlaikyti duomenis jurisdikcijoje

1. Įrenginius laikykite reikiamoje šalyje ar regione.
2. Atsarginių kopijų paskirties vietas nukreipkite į duomenų saugyklą toje pačioje jurisdikcijoje. Žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations).
3. Pasirinkite paskyros regioną, atitinkantį teisinį reikalavimą. Pasirinkimas yra nekeičiamas.

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Duomenų regionai](/lt/docs/data-regions)
- [Atitiktis BDAR](/lt/docs/legal-gdpr)
