---
title: "Ko iš tiesų reikalauja atitiktis"
description: "Kaip Rediacc savo serveriuose diegiama architektūra atitinka pagrindines atitikties sistemas ir kur atsakomybė lieka klientui."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: lt
sourceHash: "3ac5b816ec5cb564"
---

Rediacc veikia kliento įrenginiuose. Kuriant atšakas ir diegiant saugyklų duomenys lieka tuose įrenginiuose, o klientas yra ir jų valdytojas, ir tvarkytojas. To, ką [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis perskaito, kai klientas jais naudojasi, tvarkytojas yra Rediacc. Rediacc debesijoje laikomos atsarginės kopijos saugomos užšifruotos, o raktus turi klientas. Šio skyriaus puslapiuose Rediacc techninės galimybės siejamos su konkrečiais teisės aktais, pateikiant nuorodas į oficialų tekstą.

Šie puslapiai aprašo, kaip architektūra padeda įvykdyti reikalavimą. Nė vienas iš jų nėra teisinė konsultacija ar sertifikavimas. Politikos, procedūros, mokymai ir trečiųjų šalių auditai lieka kliento darbu.

## Atitikties sistemos

| Sistema | Taikymo sritis | Puslapis |
|-----------|-------|------|
| BDAR | ES duomenų apsauga | [BDAR](/lt/docs/legal-gdpr) |
| SOC 2 | Pasitikėjimo paslaugų kriterijai | [SOC 2](/lt/docs/legal-soc2) |
| HIPAA | JAV sveikatos informacija | [HIPAA](/lt/docs/legal-hipaa) |
| CCPA | Kalifornijos privatumo teisės | [CCPA](/lt/docs/legal-ccpa) |
| ISO 27001 | Informacijos saugumo kontrolės priemonės | [ISO 27001](/lt/docs/legal-iso27001) |
| PCI DSS | Mokėjimo kortelių duomenys | [PCI DSS](/lt/docs/legal-pci-dss) |
| NIS2 ir DORA | ES kibernetinis saugumas ir finansų sektoriaus atsparumas | [NIS2 ir DORA](/lt/docs/legal-nis2-dora) |
| Duomenų buvimo vietos įstatymai | PIPL, LGPD, KVKK, PIPA ir kiti | [Duomenų suverenitetas](/lt/docs/legal-data-sovereignty) |

## Bendri pagrindai

Kiekvienas sistemos puslapis remiasi tomis pačiomis galimybėmis.

- **Šifravimas saugant.** Saugoma saugykla visada užšifruota savo raktu. Saugyklų prisijungimo duomenys laikomi kliento konfigūracijoje.
- **Izoliavimas.** Kiekviena saugykla veikia savo Docker demone su savo tinklu, todėl skirtingų saugyklų konteineriai tarpusavyje nebendrauja.
- **Vietinės atšakos.** `rdc repo fork` per kelias sekundes padaro kopiją tame pačiame įrenginyje, nieko neperduodant tinklu.
- **Šifruota atsarginė kopija.** `rdc repo push` ir `rdc repo pull` perkelia šifruotus tomus per SSH. Žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations).
- **Audito žurnalas.** Įrašomi autentifikavimas, API žetonai, konfigūracijų duomenų saugyklos operacijos, licencijavimas ir CLI operacijos įrenginiuose. Organizacijos administratoriai juos skaito portalo veiklos puslapyje; eksportas pateikiamas paprašius per pagalbą.
- **Pasirenkama konfigūracijų duomenų saugykla.** Konfigūracijos užšifruojamos kliento pusėje prieš įkeliant, o serveris laiko tik šifruotą tekstą. Žr. [Konfigūracijų duomenų saugykla](/lt/docs/config-storage).
- **Incidentų įrodymai.** Mokami planai prideda incidentų terminų skaičiavimą. Kiekvienos saugyklos tinklo srauto įrašai planuojami ir Rediacc debesijoje laikomose paskyrose dar neprieinami. Žr. [Reagavimas į incidentus](/lt/docs/incident-response).

## Ko tai neapima

Paskyrų paslaugą (portalą, licencijavimą, audito žurnalą, konfigūracijų duomenų saugyklą) Rediacc valdo Cloudflare, JAV įmonės, infrastruktūroje, ir ji tvarko paskyros duomenis, pavyzdžiui, narių el. pašto adresus ir audito įvykius. Pasirinktas regionas lemia, kur šie duomenys laikomi: žr. [Duomenų regionai](/lt/docs/data-regions).

## Sąlygų priėmimas

Puslapyje „Paslaugų teikimo sąlygos“ adresu **/account/terms** užfiksuojama, kad narys priėmė galiojančias Paslaugų teikimo sąlygas. Jis parodomas, kai įsigalioja nauja versija. Jei sąlygos jau priimtos, rodoma priimta versija su mygtuku **Tęsti**.

- **Priimti ir tęsti** įrašo galiojančios versijos priėmimą ir grąžina į prašytą puslapį.
- **Peržiūrėti** atveria paskelbtas Paslaugų teikimo sąlygas ir Privatumo politiką iš pranešimo apie atnaujinimą ir iš teisinės informacijos kortelės paskyros nustatymuose. Kortelėje taip pat išvardytos visos paskelbtos versijos ir nario priėmimo data.

## Susiję puslapiai

- [Architektūra](/lt/docs/architecture)
- [Saugyklos](/lt/docs/repositories)
- [Paskyros saugumas ir API](/lt/docs/account-security)
