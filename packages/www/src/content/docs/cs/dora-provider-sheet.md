---
title: "Informační list poskytovatele pro DORA"
description: "Údaje o poskytovateli, které finanční subjekt přebírá do svého registru informací podle DORA: právní identita, služby, umístění dat, subdodavatelé, oznamovací lhůty a rozhodné právo."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: cs
sourceHash: "2e99d5a345f79c07"
---

Tento list uvádí, co finanční subjekt podle [nařízení (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) obvykle přebírá do svého registru informací o poskytovateli služeb IKT z řad třetích stran (prováděcí nařízení (EU) 2024/2956, šablony B_02.02, B_05.01 a B_05.02). Popisuje, co Rediacc poskytuje dnes. Položky, které jsou naplánované a ještě nedodané, jsou označené jako plánované. Klasifikace služby, posouzení kritičnosti i samotný registr zůstávají na finančním subjektu. Přiřazení k předpisům najdete na stránce [NIS2 a DORA](/cs/docs/legal-nis2-dora).

## Identita poskytovatele

| Pole | Hodnota |
|---|---|
| Právní název | {{legalName}} |
| Země registrace | Estonsko |
| Rejstřík | {{registerName}} |
| Registrační kód | {{registryCode}} |
| EUID | Bude ověřeno podle výpisu z estonského obchodního rejstříku; dodáme na vyžádání |
| DIČ pro DPH | {{vatNumber}} |
| Sídlo | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonsko |
| LEI | Nemáme |

## Služby a umístění dat

### Služby a typy pro registr

| Služba | Co to je | Typ služby v registru |
|---|---|---|
| Hostovaná služba účtů | Portál účtu a API na `<region>.rediacc.cloud`: přihlášení, organizace, předplatná, vydávání licencí, šifrované úložiště konfigurací, hostované úložiště záloh, záznamy o incidentech, hostovaná příkazová služba a AI asistent. | S19, hostovaná služba |
| Software provozovaný u zákazníka | CLI `rdc` a agent Rediacc na serveru, které finanční subjekt provozuje na vlastních strojích. Data repozitářů zůstávají na těchto strojích. | S13 (softwarová licence) spolu s S03 (řízení projektů IKT a podpora), pokud je zakoupena podpora |

Které řádky platí, záleží na tom, co finanční subjekt používá. Typy pro registr jsou navržené přiřazení. Konečnou volbu provede subjekt podle vlastních pravidel pro registr.

### Varianta provozu u zákazníka

Repozitáře, jejich démoni Dockeru a jejich data běží na strojích, které provozuje finanční subjekt, a `rdc` se k nim připojuje přes SSH. Data běžících repozitářů Rediacc zpracovává jen tehdy, když subjekt používá [hostovanou příkazovou službu](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) nebo AI asistenta. Hostované zálohy, pokud se používají, ukládá Rediacc zašifrované klíči, které drží zákazník. Používání hostované služby účtů zůstává pro funkce licencí, konfigurace a zálohování nepovinné. Viz [Architektura](/cs/docs/architecture) a [Datová suverenita](/cs/docs/legal-data-sovereignty).

### Umístění dat

Účet je veden v jednom regionu a zůstává v něm. Region se volí při registraci a později ho nelze změnit.

| Region | Doména | Umístění | Záruka umístění |
|---|---|---|---|
| Evropa | `eu.rediacc.cloud` | Evropská unie | Úložiště konfigurací, hostovaných záloh a auditních souborů v jurisdikci EU, vynucuje Cloudflare. Umístění databáze je jen doporučení polohy. |
| Spojené státy | `us.rediacc.cloud` | Východní část Severní Ameriky | Doporučení polohy, bez záruky |
| Asie a Tichomoří | `asia.rediacc.cloud` | Asie a Tichomoří | Doporučení polohy, bez záruky |

Umístěními jsou regiony Cloudflare, ne jmenovitá datová centra. Transakční e-maily pro region Asie a Tichomoří odcházejí z koncového bodu v EU. Podrobnosti jsou na stránce [Datové regiony](/cs/docs/data-regions).

## Subdodavatelé a oznamovací lhůty

### Subdodavatelé

Seznam odpovídá oddílu 7 [Smlouvy o zpracování osobních údajů](/cs/data-processing-agreement). Všechny položky jsou přímí subdodavatelé Rediacc (úroveň 1 v řetězci). Smlouva o zpracování osobních údajů žádnou hlubší úroveň neuvádí.

| Subdodavatel | Země | Úroveň | Funkce |
|---|---|---|---|
| Cloudflare, Inc. | Spojené státy; globální síť | 1 | Hosting portálu účtu a API (Workers), databáze účtů (D1), úložiště záloh hostované společností Rediacc a úložiště objektů (R2), doručování obsahu, DNS, ochrana formulářů proti botům (Turnstile), kontejnery hostované příkazové služby a AI asistenta a ukládání zpráv o aktivitě (Analytics Engine). Jen pokud zákazník přijal text o Rediacc AI: předávání chatu společnosti Anthropic (AI Gateway) a protokol těchto požadavků, bez otázek a odpovědí |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Region AWS, který obsluhuje region účtu | 1 | Doručování transakčních e-mailů, například přihlašovacích odkazů, oznámení a faktur |
| Hostinger | Evropská unie (virtuální servery) | 1 | Koncový bod pro telemetrii a pozorovatelnost, který přijímá telemetrická data a protokoly služeb |
| Anthropic Ireland, Limited | Irsko; zpracování ve Spojených státech, v Evropě, Asii a Austrálii, ukládání ve Spojených státech; pro bezpečnostní kontroly, podporu a bezpečnostní incidenty také v jiných zemích, kde působí Anthropic nebo jeho skupina | 1 | Jen pokud zákazník přijal text o Rediacc AI: odpovídání na chat pomocí modelu AI |

Poskytovatel modelu, kterého zákazník připojí k AI asistentovi nebo k vlastnímu AI agentovi, subdodavatelem není, protože ho vybírá zákazník a má s ním smlouvu. Poskytovatelé Rediacc AI subdodavateli jsou, protože je vybírá Rediacc a má s nimi smlouvu.

### Oznamovací lhůty

| Událost | Lhůta |
|---|---|
| Přidání nebo nahrazení subdodavatele | Nejméně 30 dní před změnou, aktualizací Smlouvy o zpracování osobních údajů a oznámením na e-mail účtu. Důvodná námitka v této lhůtě může vést k ukončení dotčených služeb s vrácením předem zaplacených poplatků. U Rediacc AI vlastník nebo správce přijetím textu o Rediacc AI povoluje dvě společnosti v něm jmenované a ty mohou pracovat od tohoto okamžiku. |
| Podstatná změna Obchodních podmínek | Nejméně 30 dní před nabytím účinnosti |
| Změna ceny | Nejméně 30 dní (měsíční platba) nebo 60 dní (roční platba) před fakturačním obdobím, ve kterém začne platit |
| Náprava podstatného porušení před ukončením | 30 dní od oznámení v textové podobě |
| Export dat účtu po ukončení | Do 30 dnů, poté odstranění z aktivních systémů |
| Bezpečnostní incident u Rediacc | Včasné varování do 24 hodin a oznámení do 72 hodin, obojí počítáno od chvíle, kdy se o incidentu Rediacc dozví, a závěrečná zpráva do jednoho měsíce od oznámení. Viz [Reakce na bezpečnostní incident](/cs/docs/security-incident-response). |

Pro organizace s profilem DORA je naplánované první oznámení do 4 hodin od chvíle, kdy se o incidentu Rediacc dozví, podle možností a bez záruky. Zatím není dodané. Zárukou se nestane, dokud nebude existovat jmenovaný zástup a druhá cesta pro přivolání pohotovosti. Než bude dodané, platí pro všechny organizace 24hodinové včasné varování.

## Rozhodné právo

Obchodní podmínky se řídí právem Estonské republiky. S výhradou ustanovení Obchodních podmínek o sporech má výlučnou příslušnost okresní soud v Harju (Harju Maakohus) v Tallinnu. Oddíl o rozhodčím řízení se vztahuje jen na zákazníky, jejichž hlavní místo podnikání je ve Spojených státech.

## Oznámení o incidentech a kontakt

### Kontakt pro incidenty

| Účel | Kontakt |
|---|---|
| Bezpečnostní incidenty a hlášení zranitelností | [security@rediacc.com](mailto:security@rediacc.com) |
| Otázky ke smlouvě, ochraně údajů a subdodavatelům | [contact@rediacc.com](mailto:contact@rediacc.com) |

Oznámení Rediacc o incidentech dostávají vlastníci, správci a bezpečnostní kontakt dotčené organizace v portálu a e-mailem. Samostatná kontaktní adresa pro DORA pro každou organizaci je naplánovaná a ještě nedodaná.

### Plánované a ještě nedodané

- První oznámení do 4 hodin od zjištění incidentu, podle možností a bez záruky, pro organizace s profilem DORA.
- Kontaktní adresa pro DORA pro každou organizaci jako příjemce oznámení o incidentech.
- Koncepty zpráv o incidentech podle DORA v šablonách Komise pro vlastní ohlašování finančního subjektu.
- Identifikační blok Rediacc (právní název, registrační kód, EUID, LEI, pokud ho máme) vytištěný na každém oznámení o incidentu.

### Co zůstává na finančním subjektu

- Registr informací a jeho posouzení kritičnosti.
- Klasifikace incidentů a rozhodnutí, co podat příslušnému orgánu.
- Smluvní podmínky nad rámec tohoto listu, program testování a informace o vedoucím orgánu.
