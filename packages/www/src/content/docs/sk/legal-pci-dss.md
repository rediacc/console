---
title: "Súlad s PCI DSS"
description: "Ako šifrovanie, izolácia jednotlivých repozitárov a auditný záznam Rediacc zodpovedajú požiadavkám PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: sk
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 sa vzťahuje na každú organizáciu, ktorá ukladá, spracúva alebo prenáša údaje držiteľov kariet. Referencia: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc je nástroj na správu infraštruktúry a nie je službou s certifikáciou PCI. Izolácia a šifrovanie repozitárov môžu zúžiť okruh systémov, ktoré uchovávajú údaje držiteľov kariet. Vymedzenie rozsahu, dôkazy a posúdenie zostávajú prácou organizácie a jej posudzovateľa.

## Mapovanie požiadaviek

| Požiadavka | Funkcia Rediacc |
|-------------|--------------------|
| Req 1, bezpečnostné opatrenia v sieti | Každý repozitár beží vo vlastnom démone Docker a vlastnej sieti a kontajnery rôznych repozitárov spolu nekomunikujú. |
| Req 2, bezpečné konfigurácie | Hooky životného cyklu v Rediaccfile umožňujú reprodukovateľnú konfiguráciu. Šifrovacie prihlasovacie údaje sú náhodné. |
| Req 3, ochrana uložených údajov o účtoch | Každý repozitár je v pokoji šifrovaný vlastným kľúčom. |
| Req 4, ochrana údajov pri prenose | Vzdialené operácie prebiehajú cez SSH a zálohy prenášajú šifrované zväzky. |
| Req 6, bezpečný vývoj | Fork poskytuje testovacie prostredie bez spojenia s produkciou. Fork stále obsahuje produkčné údaje, preto ich anonymizujte alebo ho zahrňte do rozsahu. |
| Req 7, obmedzenie prístupu | Prístup k jednému repozitáru nedáva prístup k inému. Overovanie kľúčom SSH. |
| Req 8, identifikácia a overovanie | Kľúče SSH, tokeny API s vymedzeným rozsahom a viazaním na IP, voliteľné dvojfaktorové overenie. |
| Req 9, fyzický prístup | Stroje má pod kontrolou zákazník. Šifrované zväzky sa bez prihlasovacích údajov nedajú prečítať. |
| Req 10, záznamy a monitorovanie | Auditný záznam zachytáva overovanie, tokeny API, úložisko konfigurácií, licencovanie a operácie na strojoch. Dá sa filtrovať podľa používateľa, tímu, typu a dátumu a exportovať do JSON. |
| Req 12.8, poskytovatelia tretích strán | Rediacc údaje repozitárov nespracúva, s výnimkou hosťovaných záloh, ktoré ukladá zašifrované, a toho, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, keď ich organizácia používa. |

## Segmentácia siete

Izolácia je predvolená pre každý repozitár, nie sada pravidiel firewallu, ktorú treba udržiavať. Repozitár na spracovanie platieb má vlastného démona Docker a vlastnú sieť, oddelené od ostatných aplikácií na tom istom stroji.

Či táto segmentácia spĺňa Req 1 pre konkrétne prostredie s údajmi držiteľov kariet, rozhoduje posudzovateľ. Opatrenia na úrovni hostiteľa, firewall samotného stroja a prístup k stroju ležia mimo hranice repozitára.

## Rozsah

Vlastný hosting môže zúžiť rozsah takto:

- V toku údajov držiteľov kariet cez Rediacc nestojí žiadny poskytovateľ cloudu.
- Šifrovacie prihlasovacie údaje sa uchovávajú v konfigurácii zákazníka.
- Fyzickú bezpečnosť spravuje zákazník.

Služba účtov Rediacc spracúva údaje o účtoch a licenciách, nie obsah repozitárov. Údaje držiteľov kariet nevkladajte do položiek úložiska konfigurácií, názvov repozitárov ani do značiek.

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Architektúra](/sk/docs/architecture)
- [Zabezpečenie účtu a API](/sk/docs/account-security)
