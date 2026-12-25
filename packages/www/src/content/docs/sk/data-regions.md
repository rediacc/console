---
title: "Dátové regióny"
description: "Kde sa ukladajú údaje účtu, čo je v jednotlivých regiónoch zaručené a ako funguje regionálne umiestnenie údajov."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: sk
sourceHash: "5f34880b7a0065fa"
---

# Dátové regióny

Účet vzniká v jednom dátovom regióne a jeho údaje sa uchovávajú v úložisku tohto regiónu. Voľba je trvalá: účet sa nedá presunúť do iného regiónu a cesta na migráciu neexistuje. Región vyberajte podľa toho, kde musia údaje zo zákona zostať, nie podľa toho, kde dnes stoja servery.

## Regióny

| Región | Doména | Umiestnenie |
|---|---|---|
| Európa (EU) | `eu.rediacc.cloud` | Európska únia |
| Spojené štáty (US) | `us.rediacc.cloud` | Východná časť Severnej Ameriky |
| Ázia a Tichomorie | `asia.rediacc.cloud` | Ázia a Tichomorie |

Umiestnenie je región služby Cloudflare, nie mesto s dátovým centrom, a Cloudflare, americká spoločnosť, mesto negarantuje.

Produkt beží na doménach `rediacc.cloud`. Dokumentácia a marketingový web sú na `www.rediacc.com`. Tamojší výber regiónu pri registrácii navrhne región podľa polohy návštevníka a pri prihlásení po krátkom odpočítavaní, ktoré sa dá zrušiť, presmeruje do regiónu účtu. Firmy s vlastným nasadením použijú vo výbere regiónu voľbu „Ste zákazník Enterprise?“. Na zistenie regiónu sa odosiela iba doména e-mailu a adresa slúži len na predvyplnenie prihlasovacej stránky.

## Čo zostáva v regióne

- **Údaje účtu:** e-mail, meno, organizácia, členstvá v tímoch, názvy strojov a auditný záznam. V prostredí Cloudflare sú čitateľné.
- **Záznamy o fakturácii a predplatnom:** balík, aktivácie a vydané licencie.
- **Šifrované bloby konfigurácie:** šifrované na strane klienta, server ich nedokáže prečítať.
- **Hosťované zálohy:** pred nahraním šifrované kľúčmi, ktoré má zákazník.
- **Transakčné e-maily:** obnovenie hesla, prihlasovacie odkazy a oznámenia, odosielané z regionálneho koncového bodu. Ázia a Tichomorie používa koncový bod v EÚ.

## Čo je globálne

- **Vydané artefakty CLI:** verejné binárne súbory v globálnej sieti CDN.
- **Marketingový web a dokumentácia:** poskytované po celom svete z okrajových lokalít.

## Infraštruktúra podľa regiónov

| Komponent | EU | US | Ázia a Tichomorie |
|---|---|---|---|
| Databáza | Odporúčané umiestnenie: východná Európa | Odporúčané umiestnenie: východ Severnej Ameriky | Odporúčané umiestnenie: Ázia a Tichomorie |
| Úložisko konfigurácií, záloh a auditu | Jurisdikcia EÚ (zaručená) | Bez jurisdikcie (podľa možností) | Bez jurisdikcie (podľa možností) |
| E-mail | Frankfurt | Virginia | Frankfurt |

V regióne EU je úložisko konfigurácií, záloh a auditného záznamu viazané na zaručenú jurisdikciu, ktorú Cloudflare vynucuje ako pevné obmedzenie. Umiestnenie databázy a úložisko v regiónoch US a Ázia a Tichomorie používajú odporúčanie umiestnenia, ktoré sa dodržiava podľa možností. Cloudflare nezaručuje, že bežia v odporúčanom regióne.

Cloudflare zostáva americkou spoločnosťou, na ktorú sa vzťahuje právo USA. Každý balík s účtom umožňuje prevádzkovať službu účtov aj na vlastnom serveri: pozrite si stránku [Inštalácia on-premise](/sk/docs/on-premise).

Každý región má vlastnú databázu a úložisko a žiadny dopyt nejde cez viac regiónov. Hranice regiónov prekračujú tri toky údajov. E-maily pre Áziu a Tichomorie odchádzajú z koncového bodu v EÚ. Telemetria zo všetkých regiónov smeruje na jeden koncový bod v EÚ. Ak organizácia prijala text o Rediacc AI, jej chaty idú cez celosvetovú sieť spoločnosti Cloudflare do spoločnosti Anthropic. Anthropic ich môže spracúvať v Spojených štátoch, Európe, Ázii a Austrálii a údaje ukladá v Spojených štátoch. Podrobnosti uvádza [Zmluva o spracúvaní osobných údajov](/sk/data-processing-agreement).

## Šifrovanie konfigurácie

Bloby konfigurácie sa šifrujú na strane klienta ešte pred nahraním, takže server má iba šifrovaný text. Jeden kľúč organizácie šifruje všetky konfigurácie a každý člen ho otvára prístupovým kľúčom alebo kódom na obnovenie. Server tento kľúč nikdy nemá. Pozrite si [Úložisko konfigurácií](/sk/docs/config-storage).

## Pre kontrolu súladu

- Používateľský účet existuje presne v jednom regióne.
- Každý región má vlastnú databázu a bucket úložiska.
- Rediacc ukladá kľúč organizácie iba v zapečatenej podobe a nedokáže ho otvoriť. Hosťovaná služba príkazov dostáva kľúče tých častí konfigurácie, ktoré otvára ([ktoré časti a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Súvisiace

- [Súlad s GDPR](/sk/docs/legal-gdpr)
- [Dátová suverenita](/sk/docs/legal-data-sovereignty)
- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Správa účtu](/sk/docs/account-management)
