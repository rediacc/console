---
title: Agentic Operations
description: Zistenia, tímový dozor, automatizované chaty, štítky stacku a spätná väzba vo webovom portáli Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: sk
sourceHash: "65ce84b8bfcd76de"
---

Funkcia Agentic Operations premieňa problémy na strojoch tímu na úlohy, ktoré tím vidí a môže riešiť. Každý problém, ktorý kontroly nájdu, napríklad zastavený kontajner alebo meškajúca záloha, otvorí jeden spoločný chat. Bezpečnostné upozornenie namiesto toho otvorí prípad a jeho chat sa začne, keď člen vyberie **Opraviť s AI**. Kontroly, ktoré hľadajú problémy, sú deterministické a nevolajú žiadny model. Model sa spustí až po kliknutí človeka.

## Findings

Každý problém je zistenie so zdrojom (upozornenie, kontrola stavu, záloha, forenzná analýza alebo spätná väzba), kódom, závažnosťou (info, warning, error alebo critical) a predmetom. Zistenie je otvorené, v oprave, opravené, odložené alebo zamietnuté. Keď problém pominie, jeho chat sa označí ako vyriešený a zostane zachovaný.

Každý kód patrí do triedy opráv, ktorá obmedzuje samostatnosť agenta:

- **Auto-safe.** Opravy s nízkym rizikom, napríklad reštart kontajnera alebo odstránenie nepoužívaných obrazov. Spúšťajú sa, keď je prítomný člen tímu, a v rámci [okna bez dozoru](/sk/docs/agentic-operations-unattended).
- **Auto-with-backup.** Spustí sa až po úspešnej snímke a po tom, ako človek odpovie na kartu s otázkou.
- **Operator-only.** Chat vypíše presný príkaz a nikdy ho nespustí.

Opravy bezpečnostných upozornení nie sú nikdy automatické ([Bezpečnostné upozornenia](/sk/docs/security-advisories)).

Server uchováva iba kódy, závažnosti, stavy a zahašované predmety. Názvy repozitárov, názvy kontajnerov a riadky záznamov zostávajú v šifrovanom tele chatu a dajú sa čítať iba s odomknutou konfiguráciou. Zlyhanie zálohy príde ako kód príčiny a jeho textový opis je zašifrovaný na stroji.

## Zapnutie tímového dozoru

1. Správca tímu otvorí nastavenia tímu.
2. Nastaví interval kontrol: vypnuté (predvolené), 15 minút, 30 minút, 1 hodina alebo 4 hodiny.

Kontroly bežia v prehliadači jedného člena tímu, ktorý má konzolu otvorenú a odomknutú, a bez takého člena sa nespustí nič. Pri intervale 1 hodina otvorí kontajner zastavený o 09:10 chat najneskôr o 10:10. Kontroly spúšťa v danom čase iba jedna odomknutá relácia.

## Automatizované chaty

Každé nové alebo zmenené otvorené zistenie otvorí alebo aktualizuje jeden chat, ktorý sa začína deterministickým textom, napríklad s kontajnerom, návratovým kódom a poslednými riadkami záznamu. Automatizované chaty vidí celý tím a v histórii chatov sú v časti **Automatizované**, nad časťou Pripnuté.

Odpoveďou člen udelí súhlas a spustí model u poskytovateľa AI, ktorý sa práve používa. Pri oprave typu auto-safe tlačidlo **Opraviť** označí zistenie pre celý tím ako opravované a otvorí jeho chat. Asistent sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky ([Chat s asistentom](/sk/docs/ai-console#assistant-chat)).

## Štítky stacku

Štítky stacku pomenúvajú komponenty, ktoré repozitár spúšťa, napríklad nginx, postgres alebo php. Podľa nich sa bezpečnostné výstrahy smerujú správnemu tímu. Ukladajú sa nezašifrované a pochádzajú z pevného zoznamu komponentov.

1. Na repozitári vyberte **Navrhnúť štítky**. Krátka konverzácia agenta prečíta súbory compose, obrazy a bežiace procesy. Štítok potrebuje ako dôkaz bežiaci proces, vrstvu obrazu alebo nainštalovaný balík a každý nesie jeden riadok tohto dôkazu.
2. Každý štítok schváľte, upravte alebo zamietnite. Predtým sa nič neuloží.
3. Alebo komponenty zo zoznamu pridávajte a odoberajte ručne, bez agenta.

## Zdieľať spätnú väzbu

**Zdieľať spätnú väzbu** nájdete v ponuke so znakom plus v poli na písanie správ. Po páde vykonávača, neúspešnej odpovedi alebo chybe stránky chat zobrazí aj kartu s touto možnosťou a model sa nevolá, kým na kartu nekliknete. Agent položí niekoľko otázok a potom pripraví hlásenie, z ktorého sú odstránené citlivé údaje. Nič sa neodošle, kým návrh neschválite.

Riadok pod poľom chatu znie „Rediacc používa AI a môže robiť chyby.“ a odkazuje na túto stránku.

## Súvisiace

- [Okno bez dozoru a kľúč stroja](/sk/docs/agentic-operations-unattended)
- [Bezpečnostné upozornenia](/sk/docs/security-advisories)
- [AI vo webovom portáli](/sk/docs/ai-console)
