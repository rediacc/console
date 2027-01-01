---
title: "Súlad s HIPAA"
description: "Ako šifrovanie a izolácia v Rediacc zodpovedajú požiadavkám HIPAA na ochranné opatrenia pre zdravotné údaje."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: sk
sourceHash: "25d5c42c279aecac"
---

Americký zákon Health Insurance Portability and Accountability Act (HIPAA) stanovuje normy na zabezpečenie chránených zdravotných údajov (PHI), ktoré majú zdravotnícke subjekty podliehajúce zákonu a ich obchodní spolupracovníci. Plné znenie: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc poskytuje technické ochranné opatrenia. Súlad s HIPAA vyžaduje aj politiky, analýzu rizík, školenia a zmluvy, ktoré žiadny softvér nezabezpečí.

## Technické ochranné opatrenia

| Požiadavka | Odkaz na predpis | Funkcia Rediacc |
|-------------|-----------|--------------------|
| Riadenie prístupu | 45 CFR 164.312(a) | Overenie kľúčom SSH, tokeny API s obmedzeným rozsahom a väzbou na IP adresu, izolácia medzi repozitármi. |
| Auditné kontroly | 45 CFR 164.312(b) | Auditný záznam pokrýva overenie, tokeny API, úložisko konfigurácií, licencovanie a operácie so strojmi, s prehľadom podľa používateľov a tímov a exportom do JSON. |
| Integrita | 45 CFR 164.312(c) | Forky uchovajú kópiu pôvodných údajov pred zmenou. `rdc repo admin validate` skontroluje šifrovaný repozitár, jeho súborový systém a konfiguráciu. |
| Šifrovanie | 45 CFR 164.312(a)(2)(iv) | Každý repozitár je v pokoji zašifrovaný vlastným kľúčom. Úložisko konfigurácií je zašifrované na strane klienta. |
| Bezpečnosť prenosu | 45 CFR 164.312(e) | Vzdialené operácie bežia cez SSH a zálohy prenášajú šifrované zväzky. |

## Administratívne a fyzické ochranné opatrenia

| Požiadavka | Funkcia Rediacc |
|-------------|--------------------|
| Prístup pracovníkov | Tokeny API s obmedzeným rozsahom a prístup podľa tímov, pričom po odobratí z tímu sa tokeny zrušia. |
| Bezpečnostné incidenty | Auditný záznam zaznamenáva, kto čo urobil, pre operácie, ktoré pokrýva. Záznamy tokov pre platené balíky, ktoré ukazujú objem a cieľ, nie obsah, sú v účtoch hosťovaných v Rediacc plánované a zatiaľ nie sú dostupné. Žiadne hlásenie špecifické pre HIPAA sa nevytvára. |
| Plánovanie pre mimoriadne situácie | Šifrované zálohovanie do viacerých cieľov cez `rdc repo push` a `rdc repo pull` a forky na obnovu. |
| Bezpečnosť priestorov a zariadení | Stroje má pod kontrolou zákazník. Odpojený repozitár je šifrovaný zväzok, ktorý sa bez prihlasovacích údajov nedá čítať. |

## Zmluvy s obchodnými spolupracovníkmi (BAA)

Softvér Rediacc beží na infraštruktúre zákazníka. Údaje repozitárov neprechádzajú cez systémy Rediacc. Výnimkou sú hosťované zálohy, ktoré sú šifrované kľúčmi, ktoré má zákazník, a to, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, keď ich zákazník používa. Samotný Rediacc neponúka žiadnu BAA. Rediacc AI sa nesmie používať s údajmi týkajúcimi sa zdravia. BAA je zvyčajne potrebná s poskytovateľom infraštruktúry, napríklad s poskytovateľom cloudu alebo kolokácie.

Voliteľné úložisko konfigurácií synchronizuje konfigurácie zašifrované klientom cez server účtov Rediacc, ktorý ich nedokáže dešifrovať. Či služba účtov Rediacc potrebuje BAA, závisí od toho, čo do nej organizácia ukladá. PHI nedávajte do položiek konfigurácie, názvov repozitárov ani tagov a svoj postup si overte s právnikom.

## Vývojové kópie

Fork repozitára s PHI obsahuje PHI. Hooky `up()` v Rediaccfile môžu po vytvorení forku spustiť vlastné skripty organizácie, ktoré odstránia PHI a tokeny. Rediacc sám z údajov identifikačné informácie neodstraňuje, preto si výsledok overte skôr, než kópiu použijú vývojári.

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Bezpečnostný model](/sk/docs/security-model)
