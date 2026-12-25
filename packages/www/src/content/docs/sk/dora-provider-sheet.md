---
title: "Informačný list poskytovateľa pre DORA"
description: "Údaje o poskytovateľovi, ktoré finančný subjekt prenáša do svojho registra informácií podľa DORA: právna identita, služby, umiestnenie údajov, subdodávatelia, oznamovacie lehoty a rozhodné právo."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: sk
sourceHash: "2e99d5a345f79c07"
---

Tento list uvádza, čo finančný subjekt podľa [nariadenia (EÚ) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) zvyčajne prenáša do svojho registra informácií o externom poskytovateľovi IKT služieb (vykonávacie nariadenie (EÚ) 2024/2956, vzory B_02.02, B_05.01 a B_05.02). Opisuje, čo Rediacc poskytuje dnes. Položky, ktoré sú plánované a ešte nie sú dodané, sú označené ako plánované. Klasifikácia služby, posúdenie kritickosti a samotný register zostávajú na finančnom subjekte. Priradenie k predpisom nájdete na stránke [NIS2 a DORA](/sk/docs/legal-nis2-dora).

## Identita poskytovateľa

| Pole | Hodnota |
|---|---|
| Obchodné meno | {{legalName}} |
| Krajina registrácie | Estónsko |
| Register | {{registerName}} |
| Registračný kód | {{registryCode}} |
| EUID | Treba potvrdiť podľa výpisu z estónskeho obchodného registra; dodáme na požiadanie |
| IČ DPH | {{vatNumber}} |
| Sídlo | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estónsko |
| LEI | Nemáme |

## Služby a umiestnenie údajov

### Služby a typy v registri

| Služba | Čo to je | Typ služby v registri |
|---|---|---|
| Hosťovaná služba účtu | Portál účtu a API na `<region>.rediacc.cloud`: prihlásenie, organizácie, predplatné, vydávanie licencií, šifrované úložisko konfigurácií, hosťované úložisko záloh, záznamy o incidentoch, hosťovaná služba príkazov a AI asistent. | S19, hosťovaná služba |
| Softvér na vlastných serveroch | CLI `rdc` a agent Rediacc na serveri, ktoré finančný subjekt prevádzkuje na vlastných strojoch. Údaje repozitárov zostávajú na týchto strojoch. | S13 (softvérová licencia) a pri zakúpenej podpore aj S03 (riadenie projektov IKT a podpora) |

Ktoré riadky platia, závisí od toho, čo finančný subjekt používa. Typy v registri sú iba navrhované priradenie. Konečné rozhodnutie prijíma subjekt podľa vlastných pravidiel pre register.

### Prevádzka na vlastných serveroch

Repozitáre, ich démony Docker a ich údaje bežia na strojoch, ktoré prevádzkuje finančný subjekt, a `rdc` sa k nim pripája cez SSH. Rediacc spracúva údaje bežiacich repozitárov iba tam, kde subjekt používa [hosťovanú službu príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) alebo AI asistenta. Hosťované zálohy, ak sa používajú, ukladá Rediacc zašifrované kľúčmi, ktoré má zákazník. Používanie hosťovanej služby účtu na funkcie licencií, konfigurácie a záloh zostáva voliteľné. Pozrite si stránky [Architektúra](/sk/docs/architecture) a [Dátová suverenita](/sk/docs/legal-data-sovereignty).

### Umiestnenie údajov

Účet sídli v jednom regióne a zostáva v ňom. Región sa volí pri registrácii a neskôr sa nedá zmeniť.

| Región | Doména | Umiestnenie | Záruka umiestnenia |
|---|---|---|---|
| Európa | `eu.rediacc.cloud` | Európska únia | Úložisko konfigurácií, hosťovaných záloh a súborov auditu v jurisdikcii EÚ, ktorú vynucuje Cloudflare. Umiestnenie databázy je iba pokyn na umiestnenie. |
| Spojené štáty | `us.rediacc.cloud` | Východ Severnej Ameriky | Pokyny na umiestnenie, bez záruky |
| Ázia a Tichomorie | `asia.rediacc.cloud` | Ázia a Tichomorie | Pokyny na umiestnenie, bez záruky |

Umiestnenia sú regióny Cloudflare, nie konkrétne dátové centrá. Transakčné e-maily pre región Ázie a Tichomoria sa odosielajú z koncového bodu v EÚ. Podrobnosti sú na stránke [Dátové regióny](/sk/docs/data-regions).

## Subdodávatelia a oznamovacie lehoty

### Subdodávatelia

Zoznam zodpovedá oddielu 7 [zmluvy o spracúvaní údajov](/sk/data-processing-agreement). Všetky položky sú priami subdodávatelia Rediacc (1. úroveň v reťazci). Zmluva o spracúvaní údajov neuvádza žiadnu hlbšiu úroveň.

| Subdodávateľ | Krajina | Úroveň | Funkcia |
|---|---|---|---|
| Cloudflare, Inc. | Spojené štáty; globálna sieť | 1 | Hosting portálu účtu a API (Workers), databáza účtov (D1), úložisko záloh hosťované v Rediacc a objektové úložisko (R2), doručovanie obsahu, DNS, ochrana formulárov pred robotmi (Turnstile), kontajnery hosťovanej služby príkazov a AI asistenta a ukladanie hlásení o aktivite (Analytics Engine). Iba ak zákazník prijal text o Rediacc AI: odovzdávanie chatu spoločnosti Anthropic (AI Gateway) a záznam týchto požiadaviek bez otázok a odpovedí |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Región AWS, ktorý obsluhuje región účtu | 1 | Doručovanie transakčných e-mailov, napríklad prihlasovacích odkazov, oznámení a faktúr |
| Hostinger | Európska únia (virtuálne servery) | 1 | Koncový bod telemetrie a pozorovateľnosti, ktorý prijíma telemetrické údaje a protokoly služieb |
| Anthropic Ireland, Limited | Írsko; spracúvanie v Spojených štátoch, Európe, Ázii a Austrálii, ukladanie v Spojených štátoch; na bezpečnostné kontroly, podporu a pri bezpečnostných incidentoch aj v iných krajinách, v ktorých pôsobí Anthropic alebo jeho skupina | 1 | Iba ak zákazník prijal text o Rediacc AI: odpovedanie na chat modelom AI |

Poskytovateľ modelu, ktorého zákazník pripojí k AI asistentovi alebo k vlastnému AI agentovi, nie je subdodávateľom, pretože si ho vyberá zákazník a má s ním zmluvu. Poskytovatelia Rediacc AI sú subdodávateľmi, pretože ich vyberá Rediacc a zmluvu s nimi má Rediacc.

### Oznamovacie lehoty

| Udalosť | Lehota |
|---|---|
| Pridanie alebo výmena subdodávateľa | Najmenej 30 dní pred zmenou, a to aktualizáciou zmluvy o spracúvaní údajov a oznámením na e-mail účtu. Dôvodná námietka v tejto lehote môže viesť k ukončeniu dotknutých služieb s vrátením vopred zaplatených poplatkov. Pri Rediacc AI vlastník alebo správca povolí dve spoločnosti uvedené v texte o Rediacc AI tým, že ho prijme, a tie môžu pracovať od tohto okamihu. |
| Podstatná zmena obchodných podmienok | Najmenej 30 dní pred nadobudnutím účinnosti |
| Zmena ceny | Najmenej 30 dní (mesačná platba) alebo 60 dní (ročná platba) pred fakturačným obdobím, v ktorom sa uplatní |
| Náprava podstatného porušenia pred ukončením | 30 dní od oznámenia v textovej podobe |
| Export údajov účtu po ukončení | Do 30 dní, potom vymazanie z aktívnych systémov |
| Bezpečnostný incident v Rediacc | Včasné varovanie do 24 hodín a oznámenie do 72 hodín, oboje počítané od okamihu, keď sa o incidente dozvie Rediacc, a záverečná správa do jedného mesiaca od oznámenia. Pozrite si stránku [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response). |

Prvé oznámenie do 4 hodín od okamihu, keď sa o incidente dozvie Rediacc, pre organizácie s profilom DORA bez záruky je plánované a ešte nie je dodané. Kým nebude určený zástupca a druhá cesta pohotovostného upozornenia, pôjde o snahu, nie o záruku. Kým nie je dodané, pre každú organizáciu platí včasné varovanie do 24 hodín.

## Rozhodné právo

Obchodné podmienky sa riadia právom Estónskej republiky. S výhradou ustanovení Podmienok o sporoch má výlučnú právomoc Okresný súd Harju (Harju Maakohus) v Talline. Oddiel o rozhodcovskom konaní sa vzťahuje iba na zákazníkov, ktorých hlavné miesto podnikania je v Spojených štátoch.

## Oznámenia o incidentoch a kontakt

### Kontakt pre incidenty

| Účel | Kontakt |
|---|---|
| Bezpečnostné incidenty a hlásenia zraniteľností | [security@rediacc.com](mailto:security@rediacc.com) |
| Otázky k zmluve, ochrane údajov a subdodávateľom | [contact@rediacc.com](mailto:contact@rediacc.com) |

Oznámenia o incidentoch od Rediacc dostávajú vlastníci, správcovia a bezpečnostný kontakt dotknutej organizácie na portáli a e-mailom. Samostatná kontaktná adresa pre DORA pre každú organizáciu je plánovaná a ešte nie je dodaná.

### Plánované a ešte nedodané

- Prvé oznámenie do 4 hodín od okamihu, keď sa o incidente dozvieme, bez záruky, pre organizácie s profilom DORA.
- Kontaktná adresa pre DORA pre každú organizáciu ako príjemca oznámení o incidentoch.
- Návrhy správ o incidentoch podľa DORA vo vzoroch Komisie pre vlastné hlásenia finančného subjektu.
- Identifikačný blok Rediacc (obchodné meno, registračný kód, EUID, LEI, ak ho budeme mať) vytlačený na každom oznámení o incidente.

### Čo zostáva na finančnom subjekte

- Register informácií a jeho posúdenie kritickosti.
- Klasifikácia incidentov a rozhodnutie, čo predložiť príslušnému orgánu.
- Zmluvné podmienky nad rámec tohto listu, program testovania a informácie o riadiacom orgáne.
