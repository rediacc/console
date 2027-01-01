---
title: "Bezpečnostný model: konzola, stroje a prehliadač"
description: "Ako príkazová služba, priepustky strojov a prehliadač chránia tajomstvá a čomu nezabráni žiadna architektúra."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: sk
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Bezpečnostný model: konzola, stroje a prehliadač

Táto stránka opisuje, čo chráni príkaz spustený z webovej konzoly, ako sa ľudia dostávajú k strojom a čo stráži prehliadač. Širší model opisuje [Bezpečnostný model](/sk/docs/security-model).

## Príkazová služba

Príkazová služba spúšťa príkazy pre [webovú konzolu](/sk/docs/web-console) ([Proxy a vykonávač](/sk/docs/proxy-and-executor)).

- Prehliadač pred tým, ako službe čokoľvek zapečatí, overí jej podpísaný kľúč, pripnutý vo webovej aplikácii a v CLI.
- To, čo prehliadač zapečatí, je naviazané na reláciu, organizáciu a cieľ.
- Relácie sa skončia po 30 minútach nečinnosti a najneskôr po 8 hodinách.
- Každý príkaz a jeho výstup putujú medzi prehliadačom a službou príkazov zapečatené, takže server účtov medzi nimi prenáša iba šifrovaný text.
- [Nasledujúca časť](#what-the-hosted-command-service-opens-and-for-how-long) uvádza, čo hosťovaná služba príkazov otvára.
- Stroj bez zaznamenanej identity hostiteľa sa odmietne, kým ju správca raz nezaznamená: naskenuje a potom potvrdí.

## Čo otvára hosťovaná služba príkazov a na ako dlho

Konfigurácia sa ukladá zašifrovaná, v samostatných častiach. Prehliadač alebo `rdc` odovzdá hosťovanej službe príkazov kľúče tých častí, ktoré daná práca otvára, zapečatené pre túto službu. Služba tieto časti otvorí vo svojej operačnej pamäti. Kým sú otvorené, sú vo vnútri služby čitateľné. Hosťovaná služba príkazov nikdy nedostane kľúč organizácie.

| Práca | Čo služba otvára | Dokedy |
|---|---|---|
| Príkaz na stroji alebo repozitári | Daný stroj alebo repozitár a to, od čoho závisí, s prístupovými údajmi a tajomstvami repozitárov, ktoré k tomu patria. Vždy aj základné časti: položka účtu, predvolené hodnoty, kľúč SSH konfigurácie, nastavenia infraštruktúry a stavová časť (ID sietí, a môže obsahovať údaje certifikátov) a zoznam kópií, ktoré rdc nechal na strojoch | Kým sa neskončí príkaz a tiež každá úloha, ktorej priebeh sleduje |
| Príkaz, ktorý nemenuje žiadny stroj ani repozitár, napríklad `repo list` nad všetkými strojmi | Všetky stroje, všetky repozitáre s ich tajomstvami, dátové úložiská, klastre, plány zálohovania, tokeny poskytovateľov cloudu a základné časti. Token Cloudflare DNS a kľúče poskytovateľov AI nie | Do toho istého času |
| Príkaz nad samotnou konfiguráciou, napríklad `config show` alebo `config set` | Celá konfigurácia vrátane kľúčov všetkých poskytovateľov AI. Niekoľko z týchto príkazov otvára menej. `backup store key set` a `backup store key remove` otvárajú iba kľúč toho úložiska, ktoré menujú | Do toho istého času |
| AI chat | Celá konfigurácia, s ktorou chat pracuje: kľúče SSH, prístupové údaje a tajomstvá všetkých repozitárov, tokeny poskytovateľov cloudu a token Cloudflare DNS. Záznam o odstránených repozitároch zostáva v prehliadači. To isté platí pre kľúče, ktorými sa dá mazať vo vlastných úložiskách záloh zákazníka. Z kľúčov poskytovateľov AI iba ten, ktorý sa práve používa, a pri modeli, ktorý poskytuje Rediacc, žiadny | Kým sa neskončí odpoveď a tiež každá úloha a úloha na pozadí, ktorú spustila |
| Test, zoznam modelov a hlasový vstup poskytovateľa AI | Iba tento poskytovateľ: jeho kľúč, adresa a nastavenia | Kým sa neskončí odpoveď |
| Plánované spustenie, okno bez dozoru alebo kľúč stroja | Schválené stroje a repozitáre a základné časti. Žiadne tokeny poskytovateľov cloudu ani kľúče poskytovateľov AI | Kým sa neskončí spustenie. Bežiaca úloha môže pokračovať aj po okne, ak si to zvolí osoba, ktorá okno otvorila, ale nikdy nie po vypršaní schválenia |
| AI pripojená cez vzdialené MCP | Stroje a repozitáre povolenia s ich tajomstvami (všetky, ak povolenie neurčuje obmedzenie) a základné časti. Žiadne tokeny poskytovateľov cloudu ani kľúče poskytovateľov AI | Kým sa povolenie neskončí, kým ho nenahradí novšia verzia alebo kým služba neprejde do režimu spánku. Časti zostávajú otvorené aj medzi volaniami |
| Služba príkazov, ktorú prevádzkujete sami, alebo `rdc` bez `--proxy` | Hosťovaná služba príkazov sa nepoužíva a neotvára nič. Rediacc nedostáva žiadne čitateľné kľúče ani tajomstvá konfigurácie | Netýka sa |

- Niektoré príkazy otvárajú viac než stroj, dátové úložisko alebo klaster, ktorý menujú, pretože ho porovnávajú so zvyškom konfigurácie:
  - Všetky repozitáre s ich tajomstvami: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Odstránené repozitáre, ktoré sa ešte uchovávajú: `machine prune`, `repo deleted list`, `repo delete --purge-backups` a `repo undelete`, ktorý jeden z nich vráti späť
  - Všetky stroje: `cluster create`, `cluster scale`, `cluster destroy`
  - Všetky dátové úložiská: `datastore delete`, `config reconcile`, `cluster destroy`
  - Token Cloudflare DNS: `cluster create`, `cluster destroy`, `machine infra push`
- Služba dostáva aj kľúče, ktoré otvárajú politiku konfigurácie a organizácie, a jeden, ktorým sa overuje, ktorý krok bol schválený. Žiadny z nich neotvára inú časť konfigurácie.
- Služba nemá žiadny kľúč, ktorým by mohla uložiť konfiguráciu. Každú zmenu vráti a prehliadač alebo `rdc` ju skontroluje a uloží. Zmena cez vzdialené MCP čaká zapečatená, kým ju človek neschváli v prehliadači.
- Repozitár vytvorený cez hosťovanú službu príkazov tam dostane svoj kľúč; služba ho vráti zapečatený a neukladá žiadnu kópiu.
- AI chat, ktorý čaká na schválenie, nedrží nič, pokiaľ ešte nebeží úloha, ktorú spustil. Úloha na pozadí, ktorá čaká, drží konfiguráciu, kým sa neskončí.
- Chat tímu neotvára zdieľanú konfiguráciu organizácie, okrem jediného poskytovateľa AI, ktorého z nej chat používa.
- Po čase uvedenom v tabuľke už otvorené časti nič nepoužíva. Pamäť sa v tej chvíli neprepisuje.
- Niektoré príkazy počas pripájania zapíšu jeden kľúč SSH do dočasného súboru a potom súbor odstránia.
- Žiadny kontajner neslúži dvom organizáciám.
- Schválenie plánovaného spustenia leží zapečatené na serveri účtov, kým nevyprší.
- S `--proxy` pracuje `rdc` cez službu príkazov, na ktorú je nasmerované, hosťovanú alebo prevádzkovanú vami.

Táto časť je o konfigurácii. Ktoré chaty, výsledky príkazov a hlásenia o aktivite Rediacc spracúva, uvádzajú [Zásady ochrany osobných údajov](/sk/privacy-policy).

## Prístup k strojom

Ľudia sa k strojom dostávajú pomocou krátkodobých priepustok strojov: certifikátov SSH platných približne 8 hodín, vydaných autoritou, ktorú držia správcovia. Odobratý člen stratí prístup k stroju po uplynutí platnosti priepustky alebo okamžite cez núdzové odpojenie.

## V prehliadači

- Kľúč organizácie zostáva v jednom pracovnom vlákne na pozadí a nedá sa exportovať.
- Stránky zobrazujú tajomstvá maskované a odhaľujú vždy jednu hodnotu na 2 minúty.
- Prísna politika zabezpečenia obsahu povoľuje skripty iba z vlastného pôvodu webovej aplikácie.

## Čomu nezabráni žiadna architektúra

- Vývojárskym nástrojom vo vlastnom odomknutom prehliadači človeka.
- Skriptu, ktorý beží na stránke, kým je odomknutá.
- Škodlivej webovej aplikácii poskytovanej nedôveryhodným serverom.
- Rozšíreniam prehliadača s prístupom k stránke.

## Súvisiace

- [Bezpečnostný model](/sk/docs/security-model)
- [Webová konzola](/sk/docs/web-console)
- [Proxy a vykonávač](/sk/docs/proxy-and-executor)
