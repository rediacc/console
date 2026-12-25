---
title: "Reakce na bezpečnostní incident"
description: "Jak Rediacc řeší vlastní bezpečnostní incidenty: postupná oznámení zákazníkům, údaje podle čl. 33 odst. 3 GDPR, hlášení podle CRA a co dostávají zákazníci."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: cs
sourceHash: "5872c4e2491707fc"
---

Tato stránka popisuje, co se děje, když má bezpečnostní incident samotný Rediacc, například kompromitaci vlastních systémů nebo aktivně zneužívanou zranitelnost ve svých produktech. Incidenty uvnitř vlastních repozitářů zákazníka vyšetřuje a hlásí zákazník a Rediacc k tomu poskytuje nástroje pro zajištění důkazů ([Reakce na incident](/cs/docs/incident-response)). Hlášení zranitelností zvenčí se řídí [pravidly pro hlášení zranitelností](/cs/docs/security-disclosure-policy).

## Fáze

U každého incidentu běží lhůty od okamžiku, kdy se o něm Rediacc dozví. Informace se zveřejňují po fázích, protože úplný obraz je první den znám jen zřídka a čl. 33 odst. 4 GDPR umožňuje poskytovat informace postupně.

| Fáze | Termín | Obsah |
|---|---|---|
| Včasné varování | Do 24 hodin | Co je zatím známo a zda existuje podezření na úmyslné protiprávní jednání |
| Oznámení | Do 72 hodin | Povaha incidentu, prvotní posouzení a přijatá opatření |
| Závěrečná zpráva | Do jednoho měsíce od oznámení; u aktivně zneužívané zranitelnosti 14 dní poté, co je k dispozici nápravné nebo zmírňující opatření | Podrobný popis, hlavní příčina a provedená i probíhající opatření |

## Údaje podle čl. 33 odst. 3

Každá fáze obsahuje čtyři položky podle čl. 33 odst. 3 GDPR:

1. Povahu porušení, včetně kategorií a přibližného počtu subjektů údajů a záznamů.
2. Jméno a kontaktní údaje kontaktního místa.
3. Pravděpodobné důsledky.
4. Přijatá nebo navržená opatření, včetně opatření ke zmírnění nepříznivých dopadů.

Dosud neznámá hodnota je jako taková označena spolu s datem, do kterého bude známa.

## Co dostávají zákazníci

Když se incident týká některé organizace:

- Každá fáze přijde jako oznámení v portálu a e-mail vlastníkům, správcům a bezpečnostnímu kontaktu. Nastavení upozornění se neuplatní, protože jde o bezpečnostní sdělení.
- Banner v portálu odkazuje na stránku incidentu, která zobrazuje všechny zveřejněné fáze.
- Každá fáze nabízí balíček STIX 2.1 s indikátory kompromitace pro bezpečnostní nástroje.

Organizace, které se incident netýká, nedostane nic. Bezpečnostní kontakt nastavují v portálu vlastníci a správci.

## Hlášení úřadům

- **GDPR.** Je-li Rediacc zpracovatelem, postupné oznámení informuje správce údajů bez zbytečného odkladu (čl. 33 odst. 2) a o ohlášení svému úřadu rozhoduje správce údajů. Je-li Rediacc správcem údajů, ohlásí porušení příslušnému dozorovému úřadu do 72 hodin, je-li to proveditelné (čl. 33 odst. 1).
- **Akt o kybernetické odolnosti (Cyber Resilience Act).** Od 11. září 2026 ukládá čl. 14 nařízení (EU) 2024/2847 výrobci povinnost hlásit aktivně zneužívanou zranitelnost nebo závažný incident určenému týmu CSIRT a agentuře ENISA prostřednictvím jednotné platformy pro podávání zpráv, ve stejných krocích: 24 hodin, 72 hodin a závěrečná zpráva. Jeden záznam o incidentu slouží jako podklad pro oznámení zákazníkům i pro toto podání.

## Nahlášení podezření na incident

Kdo má podezření na incident, který se týká Rediacc, včetně zákazníka, který u některé součásti Rediacc vidí neočekávané chování, napíše na [security@rediacc.com](mailto:security@rediacc.com).

## Související

- [Pravidla pro hlášení zranitelností](/cs/docs/security-disclosure-policy)
- [Reakce na incident](/cs/docs/incident-response)
- [Zprávy o incidentu](/cs/docs/incident-reports)
