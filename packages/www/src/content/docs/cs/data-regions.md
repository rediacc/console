---
title: "Datové regiony"
description: "Kde jsou uložena data účtu, co je v jednotlivých regionech zaručeno a jak funguje regionální umístění dat."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: cs
sourceHash: "5f34880b7a0065fa"
---

# Datové regiony

Účet vzniká v jednom datovém regionu a jeho data jsou uložena v úložišti tohoto regionu. Volba je trvalá: účet nelze přesunout do jiného regionu a možnost migrace neexistuje. Region vybírejte podle toho, kde musí data ležet z právního hlediska, ne podle toho, kde dnes stojí servery.

## Regiony

| Region | Doména | Umístění |
|---|---|---|
| Evropa (EU) | `eu.rediacc.cloud` | Evropská unie |
| Spojené státy (US) | `us.rediacc.cloud` | Východní část Severní Ameriky |
| Asie a Tichomoří | `asia.rediacc.cloud` | Asie a Tichomoří |

Umístěním je region Cloudflare, ne město s datovým centrem, a Cloudflare, americká společnost, žádné konkrétní město neslibuje.

Produkt běží na doménách `rediacc.cloud`. Dokumentace a marketingový web jsou na `www.rediacc.com`. Tamní výběr regionu při registraci navrhne region podle polohy návštěvníka a při přihlášení po krátkém odpočtu, který lze zrušit, přesměruje do regionu účtu. Firmy s vlastním nasazením použijí ve výběru volbu „Jste zákazník Enterprise?“. K nalezení regionu se odesílá jen doména e-mailové adresy a adresa pouze předvyplní přihlašovací stránku.

## Co zůstává v regionu

- **Data účtu:** e-mail, jméno, organizace, členství v týmech, názvy strojů a auditní log. U Cloudflare jsou čitelná.
- **Záznamy o fakturaci a předplatném:** tarif, aktivace a vydané licence.
- **Šifrované bloby konfigurace:** šifrované u klienta, pro server nečitelné.
- **Hostované zálohy:** před nahráním šifrované klíči, které drží zákazník.
- **Transakční e-maily:** obnovení hesla, přihlašovací odkazy a oznámení, odesílané z regionálního koncového bodu. Asie a Tichomoří používá koncový bod v EU.

## Co je globální

- **Vydání CLI:** veřejné binární soubory na globální síti CDN.
- **Marketingový web a dokumentace:** poskytované po celém světě z okrajových (edge) lokalit.

## Infrastruktura v jednotlivých regionech

| Součást | EU | US | Asie a Tichomoří |
|---|---|---|---|
| Databáze | Preference východní Evropy | Preference východní části Severní Ameriky | Preference Asie a Tichomoří |
| Úložiště konfigurací, záloh a auditu | Jurisdikce EU (zaručeno) | Bez jurisdikce (bez záruky) | Bez jurisdikce (bez záruky) |
| E-mail | Frankfurt | Virginia | Frankfurt |

V regionu EU je úložiště konfigurací, záloh a auditního logu vázáno na zaručenou jurisdikci, kterou Cloudflare vynucuje jako pevné omezení. Umístění databáze a úložiště v regionech US a Asie a Tichomoří se řídí pouze preferencí polohy, která je bez záruky. Cloudflare nezaručuje, že v požadovaném regionu skutečně poběží.

Cloudflare zůstává americkou společností podléhající právu USA. S každým tarifem s účtem lze také provozovat službu účtů na vlastním serveru: viz [Instalace on-premise](/cs/docs/on-premise).

Každý region má vlastní databázi a úložiště a dotazy napříč regiony neexistují. Hranice regionů překračují tři datové toky. E-maily pro Asii a Tichomoří odcházejí z koncového bodu v EU. Telemetrie ze všech regionů směřuje na jeden koncový bod v EU. Pokud organizace přijala text o Rediacc AI, jdou její chaty přes celosvětovou síť Cloudflare do společnosti Anthropic. Anthropic je může zpracovávat ve Spojených státech, v Evropě, Asii a Austrálii a data ukládá ve Spojených státech. Podrobnosti uvádí [Smlouva o zpracování osobních údajů](/cs/data-processing-agreement).

## Šifrování konfigurace

Bloby konfigurace se před nahráním šifrují u klienta, takže server má jen šifrovaný text. Každou konfiguraci šifruje jeden klíč organizace a každý člen ho otevírá přístupovým klíčem nebo obnovovacím kódem. Server tento klíč nikdy nemá. Viz [Úložiště konfigurací](/cs/docs/config-storage).

## Pro kontrolu souladu

- Uživatelský účet existuje právě v jednom regionu.
- Každý region má vlastní databázi a bucket úložiště.
- Rediacc ukládá klíč organizace jen v zapečetěné podobě a nemůže ho otevřít. Hostovaná příkazová služba dostává klíče těch částí konfigurace, které otevírá ([které části a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Související

- [Soulad s GDPR](/cs/docs/legal-gdpr)
- [Datová suverenita](/cs/docs/legal-data-sovereignty)
- [Úložiště konfigurací](/cs/docs/config-storage)
- [Správa účtu](/cs/docs/account-management)
