---
title: "Soulad s HIPAA"
description: "Jak šifrování a izolace v Rediacc odpovídají požadavkům HIPAA na opatření k ochraně zdravotních informací."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: cs
sourceHash: "25d5c42c279aecac"
---

Zákon o přenositelnosti a odpovědnosti zdravotního pojištění (HIPAA) stanoví v USA pravidla pro ochranu chráněných zdravotních informací (PHI), které mají subjekty spadající pod zákon a jejich obchodní partneři. Úplné znění: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc poskytuje technická opatření. Soulad s HIPAA vyžaduje také vnitřní pravidla, analýzu rizik, školení a smlouvy, které žádný software nedodá.

## Technická opatření

| Požadavek | Odkaz | Co nabízí Rediacc |
|-------------|-----------|--------------------|
| Řízení přístupu | 45 CFR 164.312(a) | Ověřování klíčem SSH, API tokeny s omezeným rozsahem a vazbou na IP, izolace mezi repozitáři. |
| Auditní kontroly | 45 CFR 164.312(b) | Auditní log zahrnuje ověřování, API tokeny, úložiště konfigurací, licencování a operace na strojích, s přehledem po uživatelích a týmech a exportem do JSON. |
| Integrita | 45 CFR 164.312(c) | Forky uchovávají kopii původních dat před změnou. `rdc repo admin validate` kontroluje šifrovaný repozitář, jeho souborový systém a konfiguraci. |
| Šifrování | 45 CFR 164.312(a)(2)(iv) | Každý repozitář je v klidu šifrovaný vlastním klíčem. Úložiště konfigurací se šifruje na straně klienta. |
| Zabezpečení přenosu | 45 CFR 164.312(e) | Vzdálené operace běží přes SSH a zálohy přenášejí šifrované svazky. |

## Administrativní a fyzická opatření

| Požadavek | Co nabízí Rediacc |
|-------------|--------------------|
| Přístup pracovníků | API tokeny s omezeným rozsahem a přístup podle týmů; při odebrání z týmu se tokeny odvolají. |
| Bezpečnostní incidenty | Auditní log zaznamenává, kdo co udělal, u operací, které zahrnuje. Záznamy toků pro placené tarify, které ukazují objem a cíl, ne obsah, jsou plánované a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Žádná zpráva specifická pro HIPAA se negeneruje. |
| Plánování pro nouzové situace | Šifrovaná záloha do více cílů pomocí `rdc repo push` a `rdc repo pull` a forky pro obnovu. |
| Bezpečnost prostor a zařízení | Stroje ovládá zákazník. Nepřipojený repozitář je šifrovaný svazek, který bez přihlašovacích údajů nelze přečíst. |

## Smlouvy s obchodními partnery

Software Rediacc běží na infrastruktuře zákazníka. Data repozitářů neprocházejí systémy Rediacc, s výjimkou hostovaných záloh, které jsou šifrované klíči zákazníka, a toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, když je zákazník používá. Rediacc sám žádnou smlouvu BAA nenabízí. Rediacc AI se nesmí používat se zdravotními údaji. Smlouva BAA je obvykle potřeba s poskytovatelem infrastruktury, například s cloudovým nebo kolokačním hostingem.

Volitelné úložiště konfigurací synchronizuje konfigurace zašifrované klientem přes server účtů Rediacc, který je nedokáže dešifrovat. Zda služba účtů Rediacc potřebuje BAA, závisí na tom, co v ní organizace ukládá. PHI nedávejte do položek konfigurace, názvů repozitářů ani štítků a svůj postup si potvrďte s právním poradcem.

## Vývojové kopie

Fork repozitáře s PHI obsahuje PHI. Hooky `up()` v souboru Rediaccfile mohou po vytvoření forku spustit vlastní skripty organizace, které odstraní PHI a tokeny. Rediacc sám z dat údaje umožňující identifikaci osob neodstraňuje, proto výsledek ověřte dřív, než kopii začnou používat vývojáři.

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Úložiště konfigurací](/cs/docs/config-storage)
- [Model zabezpečení](/cs/docs/security-model)
