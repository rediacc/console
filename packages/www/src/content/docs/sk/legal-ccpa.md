---
title: "Súlad s CCPA"
description: "Ako model vlastného hostingu Rediacc pomáha plniť požiadavky zákona California Consumer Privacy Act na ochranu údajov spotrebiteľov."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: sk
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) je zákon štátu Kalifornia, ktorý dáva kalifornským spotrebiteľom práva k ich osobným údajom vrátane práva vedieť, aké údaje sa zbierajú, práva na ich vymazanie a práva odmietnuť ich predaj.

Zdroj: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Priradenie práv spotrebiteľov

CCPA sa zameriava na práva spotrebiteľov týkajúce sa osobných údajov. Rediacc je nástroj na vlastný hosting nasadený na vašej infraštruktúre, nie služba tretej strany, ktorá zbiera alebo predáva údaje spotrebiteľov. Nasledujúca tabuľka priraďuje práva podľa CCPA k tomu, ako Rediacc pomáha vašej organizácii dosiahnuť súlad.

| Právo podľa CCPA | Požiadavka | Funkcia Rediacc |
|-----------|-------------|-------------------|
| Právo vedieť (1798.100) | Zverejniť kategórie a účely zbieraných údajov | Auditné záznamy sledujú všetky operácie s údajmi. Vlastný hosting: vaša organizácia má úplný prehľad o tom, aké údaje sú v každom repozitári. |
| Právo na vymazanie (1798.105) | Na požiadanie vymazať osobné údaje spotrebiteľa | `rdc repo delete` zastaví aplikáciu a jej šifrovaný zväzok odstráni po najmenej 7 dňoch. Ak ho treba vymazať bez tohto čakania, človek pridá `--now` pri termináli. Fork sa odstráni hneď. Časť [Vymazanie](/sk/docs/legal-gdpr#erasure) menuje kópie, ktoré zostávajú, kým sa o ne niekto nepostará. |
| Právo odmietnuť (1798.120) | Nepredávať ani nezdieľať osobné údaje | Údaje repozitárov zostávajú na serveroch zákazníka. Rediacc ich dostáva iba ako šifrované zálohy, ak zákazník používa jeho hosťované úložisko záloh, a ako to, čo čítajú hosťovaná služba príkazov a AI chat, ak ich zákazník používa. Rediacc nepredáva osobné údaje. Úložisko konfigurácií sa šifruje na strane klienta, takže jeho server ho nevie prečítať. |
| Bezpečnosť údajov (1798.150) | Zaviesť primerané bezpečnostné opatrenia | Šifrovanie AES-256 uložených údajov pre každý repozitár, izolácia siete, prístup iba cez SSH, izolované démony Docker, auditné záznamy. Úložisko konfigurácií sa šifruje na strane klienta. |

## Postavenie poskytovateľa služieb

Rediacc nemá prístup k údajom spotrebiteľov v repozitároch zákazníka, s výnimkou toho, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, keď ich zákazník používa. Rediacc prevádzkuje IT tím zákazníka na jeho vlastnej infraštruktúre. Spoločnosť Rediacc však dostáva údaje o účte, údaje o licenciách a telemetriu, ako uvádzajú [Zásady ochrany osobných údajov](/sk/privacy-policy), a tiež šifrované konfigurácie a zálohy, ak zákazník používa jej hosťované úložisko. Z toho vyplýva:

- Bez hosťovanej služby príkazov a AI chatu Rediacc nespracúva údaje repozitárov na strojoch zákazníka
- Pre hosťované služby, ako je úložisko konfigurácií a záloh, hosťovaná služba príkazov a AI chat, platí [Zmluva o spracúvaní osobných údajov](/sk/data-processing-agreement)
- Vaše povinnosti podľa CCPA sú medzi vašou organizáciou a vašimi spotrebiteľmi

## Inventár údajov

Každý repozitár Rediacc je samostatná šifrovaná jednotka údajov s jedinečným GUID. Môžete presne zinventarizovať, ktoré údaje sa kde nachádzajú:

- `rdc machine status <machine> --repositories` vypíše všetky repozitáre na stroji s veľkosťou a stavom pripojenia
- Každý repozitár je izolovaný na úrovni súborového systému, siete a kontajnerov
- Vzťahy medzi forkmi sa sledujú, takže viete určiť všetky kópie súboru údajov

CCPA vyžaduje mapovanie údajov. Model repozitárov Rediacc ho poskytuje: jedno GUID na súbor údajov, ktoré sa dá vypísať pre každý stroj, a sledovaný pôvod forkov.
