---
title: Agentní provoz
description: Nálezy, hlídač týmu, automatické chaty, štítky stacku a sdílení zpětné vazby ve webovém portálu Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: cs
sourceHash: "65ce84b8bfcd76de"
---

Agentní provoz dělá z problémů na strojích týmu práci, kterou tým vidí a na kterou může reagovat. Každý problém, který kontroly najdou, například zastavený kontejner nebo zpožděná záloha, otevře jeden sdílený chat. Bezpečnostní upozornění místo toho otevře případ a jeho chat začne ve chvíli, kdy člen vybere **Opravit s AI**. Kontroly, které problémy hledají, jsou deterministické a nevolají žádný model. Model běží jen po kliknutí člověka.

## Nálezy

Každý problém je nález se zdrojem (bezpečnostní upozornění, kontrola stavu, záloha, forenzní analýza nebo zpětná vazba), kódem, závažností (info, warning, error nebo critical) a předmětem. Nález je otevřený, opravuje se, je opravený, odložený nebo zamítnutý. Když nález pomine, jeho chat se označí jako vyřešený a zůstane zachovaný.

Každý kód patří do třídy oprav, která omezuje samostatnost agenta:

- **Bezpečné automaticky.** Opravy s nízkým rizikem, například restart kontejneru nebo odstranění nepoužívaných obrazů. Běží, když je přítomen člen týmu, a také během [časového okna bez dohledu](/cs/docs/agentic-operations-unattended).
- **Automaticky se zálohou.** Běží jen po úspěšném snímku a poté, co člověk odpoví na kartu s otázkou.
- **Jen pro obsluhu.** Chat vypíše přesný příkaz a nikdy ho nespustí.

Opravy bezpečnostních upozornění nejsou nikdy automatické ([Bezpečnostní upozornění](/cs/docs/security-advisories)).

Server ukládá jen kódy, závažnosti, stavy a zahashované předměty. Názvy repozitářů, názvy kontejnerů a řádky protokolů zůstávají v zašifrovaném těle chatu a lze je číst jen s odemčenou konfigurací. Selhání zálohy přijde jako kód důvodu a jeho textový popis se šifruje na stroji.

## Zapnutí hlídače týmu

1. Správce týmu otevře nastavení týmu.
2. Nastaví interval kontrol: vypnuto (výchozí), 15 minut, 30 minut, 1 hodina nebo 4 hodiny.

Kontroly běží v prohlížeči jednoho člena týmu, který má konzoli otevřenou a odemčenou, a bez takového člena neběží nic. Při intervalu 1 hodina se chat ke kontejneru, který se zastavil v 09:10, otevře nejpozději v 10:10. Kontroly spouští vždy jen jedna odemčená relace.

## Automatické chaty

Každý nový nebo změněný otevřený nález otevře nebo aktualizuje jeden chat, který začíná deterministickým textem, například s kontejnerem, návratovým kódem a posledními řádky protokolu. Automatické chaty jsou sdílené s týmem a v historii chatů jsou v sekci **Automatizované**, nad sekcí Připnuté.

Odpověď je kliknutí se souhlasem, které spustí model u právě používaného poskytovatele AI. U opravy bezpečné pro automatické provedení tlačítko **Opravit** označí nález pro celý tým jako opravovaný a otevře jeho chat. Asistent se před některými kroky člena zeptá a jiné kroky mohou proběhnout bez dotazu ([Chat s asistentem](/cs/docs/ai-console#assistant-chat)).

## Štítky stacku

Štítky stacku pojmenovávají komponenty, které v repozitáři běží, například nginx, postgres nebo php. Směrují bezpečnostní výstrahy ke správnému týmu. Ukládají se nešifrované a pocházejí z pevného seznamu komponent.

1. U repozitáře vyberte **Navrhnout štítky**. Krátká konverzace s agentem přečte soubory compose, obrazy a běžící procesy. Štítek potřebuje jako důkaz běžící proces, vrstvu obrazu nebo nainstalovaný balíček a u každého je jeden řádek tohoto důkazu.
2. Každý štítek schvalte, upravte nebo zamítněte. Před tím se nic neuloží.
3. Nebo komponenty ze seznamu přidávejte a odebírejte ručně, bez agenta.

## Sdílení zpětné vazby

**Sdílet zpětnou vazbu** najdete v nabídce pod tlačítkem plus u pole pro zprávu. Po pádu vykonavatele, neúspěšném kroku konverzace nebo chybě stránky chat navíc zobrazí kartu s touto nabídkou a dokud na kartu nekliknete, žádný model se nevolá. Agent položí několik otázek a pak připraví hlášení, ze kterého jsou citlivé údaje odstraněné. Nic se neodešle, dokud koncept neschválíte.

Řádek pod polem chatu říká „Rediacc používá AI a může dělat chyby.“ a odkazuje na tuto stránku.

## Související

- [Časové okno bez dohledu a klíč stroje](/cs/docs/agentic-operations-unattended)
- [Bezpečnostní upozornění](/cs/docs/security-advisories)
- [AI ve webovém portálu](/cs/docs/ai-console)
