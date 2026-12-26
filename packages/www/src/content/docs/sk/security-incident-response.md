---
title: "Reakcia na bezpečnostné incidenty"
description: "Ako Rediacc rieši vlastné bezpečnostné incidenty: postupné oznámenia zákazníkom, polia podľa čl. 33 ods. 3 GDPR, nahlasovanie podľa CRA a čo zákazníci dostávajú."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: sk
sourceHash: "5872c4e2491707fc"
---

Táto stránka opisuje, čo sa deje, keď má bezpečnostný incident samotný Rediacc, napríklad narušenie vlastných systémov alebo aktívne zneužívanú zraniteľnosť vo svojich produktoch. Incidenty vo vlastných repozitároch zákazníka vyšetruje a hlási zákazník a Rediacc poskytuje nástroje na dôkazy ([Reakcia na incidenty](/sk/docs/incident-response)). Hlásenia zraniteľností zvonka sa riadia [pravidlami nahlasovania](/sk/docs/security-disclosure-policy).

## Fázy

Pri každom incidente začína lehota plynúť, keď sa o ňom Rediacc dozvie. Informácie sa uvoľňujú po fázach, pretože celý obraz je v prvý deň známy zriedka a čl. 33 ods. 4 GDPR umožňuje poskytovať informácie postupne.

| Fáza | Termín | Obsah |
|---|---|---|
| Včasné varovanie | Do 24 hodín | Čo je zatiaľ známe a či je podozrenie na zlý úmysel |
| Oznámenie | Do 72 hodín | Povaha incidentu, prvé posúdenie a prijaté opatrenia |
| Záverečná správa | Do jedného mesiaca od oznámenia, pri aktívne zneužívanej zraniteľnosti do 14 dní od sprístupnenia nápravného alebo zmierňujúceho opatrenia | Podrobný opis, hlavná príčina a vykonané aj prebiehajúce opatrenia |

## Polia podľa čl. 33 ods. 3

Každá fáza obsahuje štyri položky čl. 33 ods. 3 GDPR:

1. Povahu porušenia ochrany osobných údajov s kategóriami a približným počtom dotknutých osôb a záznamov.
2. Meno a kontaktné údaje kontaktného miesta.
3. Pravdepodobné následky.
4. Prijaté alebo navrhované opatrenia vrátane opatrení na zmiernenie nepriaznivých účinkov.

Hodnota, ktorá ešte nie je známa, sa tak označí s dátumom, do ktorého bude.

## Čo zákazníci dostávajú

Keď sa incident týka organizácie:

- Každá fáza príde ako oznámenie v portáli a ako e-mail vlastníkom, správcom a bezpečnostnému kontaktu. Nastavenia upozornení sa neuplatňujú, pretože ide o bezpečnostnú komunikáciu.
- Banner v portáli odkazuje na stránku incidentu, ktorá zobrazuje každú zverejnenú fázu.
- Každá fáza ponúka balík súborov STIX 2.1 s indikátormi kompromitácie pre bezpečnostné nástroje.

Organizácia, ktorej sa incident netýka, nedostane nič. Bezpečnostný kontakt nastavujú vlastníci a správcovia v portáli.

## Nahlasovanie úradom

- **GDPR.** Keď je Rediacc sprostredkovateľom, postupné oznámenie informuje prevádzkovateľa bez zbytočného odkladu (čl. 33 ods. 2) a o oznámení svojmu úradu rozhoduje prevádzkovateľ. Keď je Rediacc prevádzkovateľom, oznámi to príslušnému dozornému orgánu do 72 hodín, ak je to možné (čl. 33 ods. 1).
- **Akt o kybernetickej odolnosti (Cyber Resilience Act).** Od 11. septembra 2026 čl. 14 nariadenia (EÚ) 2024/2847 vyžaduje, aby výrobca nahlásil aktívne zneužívanú zraniteľnosť alebo závažný incident určenému tímu CSIRT a agentúre ENISA cez jednotnú platformu na nahlasovanie, v rovnakých krokoch do 24 hodín, do 72 hodín a záverečnou správou. Jeden záznam o incidente slúži na oznámenie zákazníkom aj na podanie úradom.

## Nahlásenie podozrenia na incident

Ak máte podozrenie na incident týkajúci sa Rediacc, napríklad ako zákazník vidíte neočakávané správanie niektorého komponentu Rediacc, napíšte na [security@rediacc.com](mailto:security@rediacc.com).

## Súvisiace

- [Pravidlá nahlasovania zraniteľností](/sk/docs/security-disclosure-policy)
- [Reakcia na incidenty](/sk/docs/incident-response)
- [Správy o incidentoch](/sk/docs/incident-reports)
