---
title: "Webová konzole"
description: "Spouštějte celé CLI rdc z prohlížeče pomocí formulářů, výběrů zdrojů, schvalování a historie běhů"
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: cs
sourceHash: "ce58fbd1a08359b1"
---

# Webová konzole

Webová konzole je rozhraní v prohlížeči nad CLI `rdc` na adrese `/account/console`. Generuje se z kontraktu CLI, takže každý příkaz má formulář s kontrolou vstupů a výběrem zdrojů a nové příkazy se objevují automaticky. Každý příkaz, který lze [spustit přes proxy](/cs/docs/proxy-and-executor#what-can-run-through-a-proxy), má také tlačítko Spustit.

Konzole je placená funkce, v tarifu Free skrytá a řízená rolemi, takže správce organizace určuje, kdo ji vidí.

## Odemčení konfigurace

Konzole čte stroje, repozitáře a další zdroje ze šifrovaného [úložiště konfigurací](/cs/docs/config-storage) a dešifruje je v prohlížeči.

- **Zamčená:** lze procházet katalog příkazů i všechny formuláře.
- **Odemčená:** příkazy se spouštějí a výběry se plní z konfigurace. Odemyká se odemykacím klíčem nebo obnovovacím kódem.

Jedno odemčení platí pro všechny otevřené karty a po opětovném načtení stránky zůstane konfigurace odemčená. Tajné údaje se zobrazují skryté a najednou se odkryje jen jedna hodnota na 2 minuty. Konfigurace se zamkne na požádání, při odhlášení nebo po době nečinnosti, kterou si člen zvolí (5 minut až 4 hodiny, ve výchozím stavu 30 minut), v mezích daných organizací. Když má tým více konfigurací, konzole otevře výchozí konfiguraci týmu. Viz [Konfigurace pro jednotlivé týmy](/cs/docs/config-storage#configs-per-team).

## Spuštění příkazu

1. Najděte příkaz v katalogu nebo pomocí palety příkazů (Cmd-K nebo Ctrl-K).
2. Vyplňte formulář. Výběry nabízejí stroje, repozitáře, datová úložiště, úložiště, clustery, poskytovatele cloudu a strategie zálohování a přijímají i hodnotu napsanou ručně.
3. Klikněte na **Spustit**. Příkaz a klíče těch částí konfigurace, které pro něj služba otevírá, putují k příkazové službě zašifrované a výstup se průběžně posílá zpět. Viz [co hostovaná příkazová služba otevírá a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Odpovídající příkazový řádek CLI zobrazený ve formuláři můžete zkopírovat do terminálu nebo skriptu.

Výběry na sebe navazují: volba stroje zúží výběr repozitářů na tento stroj a sestavovač referencí složí `name:tag@machine`. Některé výběry načtou hodnoty přímo spuštěním příkazu, například kontejnery na stroji.

Mnoho příkazů, které mění konfiguraci, například `config set` nebo `machine add`, běží také na příkazové službě. Služba změnu vrátí a prohlížeč ji zkontroluje a uloží. Příkazy, které tam běžet nemohou, například `config edit`, jdou do editoru konfigurace v konzoli, kde se změna zašifruje a odešle. Které příkazy běží vzdáleně, popisuje stránka [Proxy a vykonavatel](/cs/docs/proxy-and-executor).

## Schvalování

Nebezpečný příkaz mění nebo odstraňuje data na stroji či v repozitáři a vyžaduje schválení.

- **Bezpečný režim (výchozí).** Konzole zobrazí celý příkaz a požádá o jedno potvrzení schvalovacím klíčem, platné jednou pro tento příkaz.
- **Nebezpečně povolit.** Když to organizace povolí, člen režim zapne na 15 minut až 8 hodin. Banner ukazuje čas konce a režim skončí dříve, když se konfigurace zamkne.
- **Čeho se to netýká.** Grand repozitáře a odstraňování celých repozitářů vyžadují potvrzení i při zapnutém režimu Nebezpečně povolit a tento režim se nevztahuje na příkazy, které navrhne AI. AI se před některými kroky člena zeptá a jiné kroky mohou proběhnout bez dotazu.

Ve výchozím stavu slouží ke schvalování i odemykací přístupový klíč. Viz [Odemykací a schvalovací klíče](/cs/docs/config-storage#unlock-keys-and-approval-keys).

## Přidání stroje

Příkazová služba se připojuje jen ke strojům se zaznamenanou identitou hostitele. U nového stroje konzole zobrazí otisk a správce ho jednou potvrdí. Změněný hostitelský klíč je odmítnut, dokud správce nepotvrdí nový.

## Navigace

- **Stránky zdrojů** vypisují stroje, repozitáře a úlohy a příkazy nabízejí jako akce.
- **Historie běhů** uchovává minulé běhy po relacích, abyste si mohli prohlédnout výstup a spustit je znovu se stejnými parametry.

## Související

- [Úložiště konfigurací](/cs/docs/config-storage)
- [Proxy a vykonavatel](/cs/docs/proxy-and-executor)
- [Model zabezpečení](/cs/docs/security-model)
