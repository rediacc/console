---
title: "NIS2 ir DORA"
description: "Kaip Rediacc atitinka ES NIS2 kibernetinio saugumo direktyvos ir DORA skaitmeninės veiklos atsparumo reikalavimus."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: lt
sourceHash: "a0e6498565264559"
---

NIS2 ir DORA nustato kibernetinio saugumo ir veiklos atsparumo reikalavimus ypatingos svarbos sektoriams ir ES finansų sektoriui. Rediacc teikia technines kontrolės priemones ir incidentų įrodymus. Priskyrimas esminiams subjektams, rizikos vertinimai ir pranešimų teikimas lieka organizacijos atsakomybe.

## NIS2

[Direktyva (ES) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) taikoma „esminiams“ ir „svarbiems“ subjektams.

| Reikalavimas | Rediacc galimybė |
|-------------|--------------------|
| Rizikos valdymas (21 str.) | Kiekvienos saugyklos šifravimas saugant, saugyklų izoliavimas, prieiga prie įrenginio tik per SSH, audito žurnalas. |
| Incidentų valdymas (21 str. 2 d. b p.) | Mokamuose planuose kiekvienos saugyklos tinklo srauto įrašai kiekvienai saugyklai pasirinktu lygiu ir tyrimo laiko juosta. Srauto įrašai rodo apimtį ir paskirties vietą, o ne turinį. |
| Veiklos tęstinumas (21 str. 2 d. c p.) | `rdc repo push` ir `rdc repo pull` į šifruotas atsarginių kopijų paskirties vietas bei atšakos grįžimui atgal. |
| Tiekimo grandinė (21 str. 2 d. d p.) | Saugyklų duomenys lieka kliento įrenginiuose, išskyrus debesijos atsargines kopijas ir tai, ką perskaito [debesijos komandų paslauga](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ir DI pokalbis. Debesijos atsarginės kopijos saugomos užšifruotos pas JAV įmonę Cloudflare. Rediacc paskyrų paslauga lieka tiekėju, nebent klientas ją paleidžia pats. Naudojant Rediacc AI, Anthropic yra dar vienas tiekėjas grandinėje. |
| Tinklo saugumas (21 str. 2 d. e p.) | Po vieną Docker demoną ir tinklą kiekvienai saugyklai. |
| Šifravimas (21 str. 2 d. h p.) | Kiekviena saugykla saugant šifruojama savo raktu. Konfigūracijų duomenų saugykla šifruojama kliento pusėje. |
| Prieigos kontrolė (21 str. 2 d. i p.) | SSH raktai, apibrėžtos srities API žetonai su IP susiejimu, pasirenkamas dviejų veiksnių autentifikavimas. |
| Pranešimas apie incidentus (23 str.) | Paskelbus incidentą, pradedami skaičiuoti 24 valandų ir 72 valandų terminai. Galutinės ataskaitos mėnuo skaičiuojamas nuo pranešimo. |

### Pranešimas apie incidentus

Paskelbiant incidentą įrašomas sužinojimo momentas ir nuo jo pradedami trys terminai: 24 valandos ankstyvajam įspėjimui, 72 valandos pranešimui ir vienas kalendorinis mėnuo po pranešimo galutinei ataskaitai. Kiekvienas etapas parengiamas kaip pasirašyta ataskaita PDF, JSON ir STIX 2.1 formatais su laukų atitikmenimis direktyvai.

Ar incidentas reikšmingas ir ką siųsti CSIRT ar kompetentingai institucijai, sprendžia pats klientas. Jis pats ir teikia pranešimus. Žr. [Reagavimas į incidentus](/lt/docs/incident-response) ir [Incidentų ataskaitos](/lt/docs/incident-reports).

## DORA

[Reglamentas (ES) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) taikomas bankams, draudikams, investicinėms įmonėms ir kriptoturto paslaugų teikėjams.

| Reikalavimas | Rediacc galimybė |
|-------------|--------------------|
| IRT rizikos valdymas (6 str.) | Šifravimas, izoliavimas, audito žurnalas ir atsarginės kopijos kaip techninės kontrolės lygmuo. |
| Apsauga (9 str.) | Kiekvienos saugyklos šifravimas saugant, saugyklų izoliavimas, prieiga tik per SSH. |
| Aptikimas (10 str.) | Anomalijų detektoriai pateikia saugumo pranešimą apie neįprastą srautą, palyginti su išmoktu kiekvienos saugyklos įprastu lygiu. Jie neįrodo pažeidimo ir apima tik saugyklas, kurių srautas fiksuojamas mokamame plane. Audito žurnalas leidžia peržiūrėti pagal naudotoją ir komandą. |
| Reagavimas ir atkūrimas (11 str.) | Atšakos grįžimui atgal ir atkūrimo testavimui bei atsarginės kopijos keliose paskirties vietose. |
| Trečiųjų šalių IRT rizika (28-30 str.) | Saugyklų duomenys lieka įstaigos infrastruktūroje, išskyrus debesijos atsargines kopijas ir tai, ką perskaito debesijos komandų paslauga ir DI pokalbis. Debesijos atsarginės kopijos saugomos užšifruotos pas JAV įmonę Cloudflare. Rediacc paskyrų paslaugos naudojimą vis tiek gali reikėti registruoti kaip IRT paslaugą. |
| Atsparumo testavimas (24-27 str.) | Testuokite su atšaka, o ne su gamybine aplinka. |

### Testavimas su atšaka

1. Atšakokite gamybinę saugyklą su `rdc repo fork`.
2. Vykdykite testus su atšaka.
3. Ištrinkite atšaką su `rdc repo delete name:tag`.

Atšaka yra kopija tame pačiame įrenginyje su gamybinės aplinkos duomenimis, todėl jai taikomos tos pačios prieigos kontrolės priemonės ir duomenų išvalymas kaip gamybinei aplinkai.

## Susiję puslapiai

- [Atitikties apžvalga](/lt/docs/legal-overview)
- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [Reagavimas į saugumo incidentus](/lt/docs/security-incident-response)
