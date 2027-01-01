---
title: "Bezpečnostné pravidlá"
description: "Šifrovanie, prihlasovacie údaje, sandbox a bezpečnostné politiky hostiteľa pre repozitáre Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: sk
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Bezpečnostné pravidlá

Repozitáre sú v pokoji šifrované a navzájom izolované. Má to niekoľko dôsledkov pre aplikácie aj prevádzkovateľov. Zhŕňa ich táto stránka.

## Šifrovanie a prihlasovacie údaje

- **Šifrovanie je povinné** pre štandardné repozitáre a každý repozitár má vlastný kľúč.
- **Prihlasovacie údaje sú v konfigurácii CLI**, pri predvolenej konfigurácii v `~/.config/rediacc/rediacc.json`. Stratou konfigurácie stratíte prístup k šifrovaným zväzkom, preto ju zálohujte.
- **Prihlasovacie údaje nikdy necommitujte.** Používajte `env_file`, tajomstvá jednotlivých repozitárov (pozrite si [Tajomstvá repozitára](/sk/docs/repositories-secrets)) a tajomstvá generované v `up()`.
- **Izolácia.** Démon Docker, sieť a úložisko každého repozitára sú oddelené od všetkých ostatných repozitárov na stroji.

## Sandbox

AI agenti pracujú predvolene iba s forkami. Každý repozitár má vlastný kľúč SSH a každé pripojenie beží v sandboxe: ostatné repozitáre sa nedajú čítať, zápisy do domovského priečinka sú oddelené pre každý repozitár a hranicu vynucuje jadro.

`sudo` v sandboxe zlyhá s hlásením `no new privileges flag is set`. Je to zámer: sandbox zakazuje zvýšenie oprávnení a vlastník repozitára už má vo vnútri repozitára všetky potrebné oprávnenia. Privilegovanú prácu na hostiteľovi spúšťajte mimo sandboxu alebo z funkcie `up()` v Rediaccfile nasadenom cez `rdc repo up`.

## Bezpečnostné politiky hostiteľa

`rdc machine setup` neinštaluje žiadnu vlastnú politiku SELinux ani profil AppArmor. Kontajnery bežia pod predvolenou politikou hostiteľa na každom podporovanom operačnom systéme. Hostitelia, ktorí potrebujú prísnejšie obmedzenie na vrstve kontajnerov, ho musia nakonfigurovať pred nasadením.

| Operačný systém | Predvolená politika |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor so štandardným profilom kontajnerov Docker |
| Fedora 43, Oracle Linux 10 | SELinux v režime enforcing, štandardný kontext kontajnerov, žiadna ďalšia politika |
| Debian 13 | AppArmor je dostupný, ale nevynucuje sa na všetkých doménach. Profil Docker sa uplatňuje naďalej |

Služba prestane podliehať profilu AppArmor len vtedy, keď jej súbor compose uvádza `security_opt: [apparmor=unconfined]`. Ak nastavenie zlyhá, pretože SELinux odmietol prístup, pozrite si [Riešenie problémov](/sk/docs/troubleshooting).

## Súvisiace

- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Požiadavky](/sk/docs/requirements)
- [Bezpečnostný model](/sk/docs/security-model)
