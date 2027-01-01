---
title: "Bezpečnostný model: agenti a politika"
description: "K čomu sa dostane povolenie agenta a vzdialená MCP URL, ako dlho platia a ako ich obmedzuje politika organizácie a tímu."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: sk
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Bezpečnostný model: agenti a politika

AI agent sa k Rediacc pripája cez vzdialenú MCP URL. Táto stránka uvádza, k čomu sa s touto URL dá dostať a ktorá politika ju obmedzuje. Širší model opisuje [Bezpečnostný model](/sk/docs/security-model).

## Agenti a vzdialené MCP

![Priebeh vzdialeného MCP](/img/security-remote-mcp-flow.svg)

Povolenie agenta je držiteľ kľúča za vzdialenou MCP URL. Otvára jednu konfiguráciu alebo iba stroje a repozitáre, ktoré povolenie uvádza. Povolenie, ktoré uvádza stroje, ale žiadne repozitáre, dosiahne na repozitáre umiestnené na týchto strojoch. Nikdy nenesie kľúč organizácie. Agent číta najviac to, čo používateľ, v mene ktorého koná. Hosťovaná služba príkazov môže otvorené časti držať vo svojej operačnej pamäti aj medzi volaniami, kým sa povolenie neskončí ([podrobnosti](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Platnosť.** URL platí predvolene 7 dní a najviac 30 dní, potom vyprší alebo sa zruší. Klient s vypršaným povolením sa musí autorizovať znova.
- **Rozsah.** Povolenie platí pre jednu konfiguráciu v jednom regióne (eu, us alebo asia). URL predložená inému regiónu sa odmietne s uvedením správneho regiónu a nikdy sa nepreposiela. Inštalácia na vlastných serveroch je vždy jeden región.
- **Schválenie.** Agent koná iba tam, kde to dovoľuje aj súhlas človeka, aj strop politiky. Niektoré kroky čakajú na schválenie človeka a iné kroky môžu prebehnúť bez otázky.
- **Obmedzenia.** Agent nemôže upravovať politiku, čítať hodnoty tajomstiev ani rozširovať vlastné povolenie.
- **Rozsah škôd.** Samotná URL neotvorí nič. Uniknutý prístupový údaj koná ako daný používateľ v tejto jednej konfigurácii, kým povolenie nevyprší alebo sa nezruší. Zrušte ho v portáli účtu.

Výstup nástrojov sa dostane k poskytovateľovi modelu, ktorého pripojí používateľ a ktorého Rediacc nevyberá. Pozrite si stránku [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety).

### Vlastné servery

Inštalácie na vlastných serveroch nemajú v ceste žiadnu hosťovanú súčasť. Hranicu hosťovanej služby nahrádza prístup k hostiteľovi a volania nástrojov bežia na vlastnej príkazovej službe zákazníka.

## Politika

![Strop politiky](/img/security-policy-ceiling.svg)

Agent koná iba tam, kde to dovoľuje súhlas človeka aj prienik politiky organizácie a tímu.

Politika je samostatný zapečatený záznam. Server ho nedokáže čítať a znova podstrčený alebo zamenený záznam neprejde kontrolou integrity.

- **Kto ju zapisuje.** Politiku organizácie zapisuje iba vlastník alebo správca organizácie. Politiku tímu zapisuje správca tímu, vlastník alebo správca.
- **Ako.** Zápis vyžaduje 2FA, zvýšenú reláciu a schválenie.
- **Kto ju číta.** Každý člen a každá príkazová služba, ktorá ho obsluhuje.
- **Zámky.** Nastavenie, ktoré organizácia uzamkne, sa v politike tímu ignoruje.
- **Bez politiky.** Konfigurácia bez záznamu politiky používa predvolené pravidlo podľa roly: vlastníci a správcovia môžu konať, členovia nie. Cez príkazovú službu aj vlastník alebo správca mení originálnu aplikáciu len s prístupovým kľúčom pre tento jeden krok. Vyžaduje sa vo webovej konzole, aj na karte asistenta, a `rdc --proxy` vypíše odkaz na schvaľovaciu stránku. Pripojená AI nemení žiadny originál.

## Súvisiace

- [Bezpečnostný model](/sk/docs/security-model)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Bezpečnostný model: konzola, stroje a prehliadač](/sk/docs/security-model-console)
