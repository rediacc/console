---
title: Okno bez dozoru a kľúč stroja
description: "Nechajte agenta pracovať cez noc, keď pri tom nikto nie je: okno na 8, 12 alebo 24 hodín, alebo kľúč stroja, a riziká oboch možností."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: sk
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

V predvolenom nastavení sa na strojoch tímu nič nedeje, kým pri tom nikto nie je. Správca tímu môže agentovi povoliť prácu bez dozoru počas pevne určeného okna. Vlastník organizácie si môže namiesto toho zvoliť kľúč stroja, ktorý funguje najviac 30 dní. Obe možnosti sa týkajú iba opráv typu auto-safe ([Agentic Operations](/sk/docs/agentic-operations#findings)).

## Otvorenie okna

1. Pri odomknutí zaškrtne správca tímu políčko **Nechať agenta pracovať, keď tu nikto nie je**.
2. Vyberte 8, 12 alebo 24 hodín.
3. Prečítajte si upozornenie pod výberom a zaškrtnite jeho políčko. Na začiatku nie je zaškrtnuté a okno sa otvorí až po jeho zaškrtnutí. Súhlas sa zaznamená spolu s verziou textu, časom, používateľom a organizáciou. Nová verzia textu si pred ďalším použitím vyžiada súhlas znova.

Počas okna:

- Vykonávač otvorí vo svojej operačnej pamäti schválené stroje a repozitáre, kľúč SSH a nastavenia konfigurácie ([podrobnosti](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Schválenie leží zapečatené na serveri účtov, kým nevyprší.
- Spúšťa kontroly v intervale tímu a uplatňuje iba opravy typu auto-safe.
- Každá iná oprava a každá voľba, pri ktorej by mohlo dôjsť k strate údajov, čaká ako karta s otázkou v automatizovanom chate. Správcovia tímu dostanú oznámenie a výstrahu.
- Vykonávač sa hlási každé 2 minúty. Okno, ktoré mlčí 10 minút, sa označí ako zastavené, otvorí sa zistenie o zastavenom agentovi a upozorní sa správca, ktorý okno otvoril, aj správcovia tímu.

## Koniec okna

Vykonávač nezačne žiadnu novú prácu a požiada správcu, ktorý okno otvoril, aby si vybral jednu z dvoch odpovedí. Voľba **Pokračovať do dokončenia aktuálnej úlohy (najviac 2 hodiny)** nechá bežiacu úlohu pokračovať, kým sa nedokončí, najneskôr však do vypršania schválenia, a potom kontajner odstráni. Voľba **Odstrániť kontajner teraz** ho odstráni ihneď. Keď sa práca skončí, vykonávač zahodí otvorené časti konfigurácie. História chatu agenta zostane zachovaná.

## Riziká

Kým sa nikto nepozerá, agent môže zastaviť službu, odstrániť údaje, ktorých sa oprava týka, alebo uplatniť nesprávnu zmenu. Rediacc používa AI a AI môže robiť chyby. Na všetko, čo agent v okne urobí, sa vzťahujú Obchodné podmienky Rediacc.

Kroky, pri ktorých sa strácajú údaje, nikdy nepokrýva okno, povolenie pre príkaz ani povolenie agenta. Každý z nich si pri spustení vyžiada vlastné potvrdenie. Režim zostáva vypnutý pre každú inštaláciu, kým Rediacc neoznačí platný text súhlasu ako skontrolovaný. Dovtedy sa táto možnosť nedá zvoliť a je pri nej uvedený tento dôvod.

## Kľúč stroja

Vlastník organizácie si môže zvoliť kľúč, ktorý drží stroj, pre kontroly bez dozoru aj bez okna. Ten otvára schválené stroje a repozitáre, kľúč SSH a nastavenia konfigurácie a kľúč organizácie nemá. Platí preň rovnaké obmedzenie na opravy auto-safe a rovnaká podmienka kontroly textu.

Text upozornenia na riziko je prísnejší: kým sa neodvolá alebo nevyprší (najneskôr po 30 dňoch), kľúč na stroji dokáže otvoriť schválené stroje a repozitáre s ich tajomstvami. Súhlas sa zaznamenáva osobitne a kľúč je v zozname s tlačidlom **Odvolať**. Ukradnutý kľúč je narušenie bezpečnosti a vlastník sa o ňom dozvie z oznámenia o narušení. Zapnite ho iba na stroji, ktorému môžete dôverovať po fyzickej aj správcovskej stránke.

## Súvisiace

- [Agentic Operations](/sk/docs/agentic-operations)
- [Bezpečnostné upozornenia](/sk/docs/security-advisories)
- [Bezpečnostný model](/sk/docs/security-model)
