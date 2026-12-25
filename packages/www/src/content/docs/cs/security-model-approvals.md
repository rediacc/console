---
title: "Model zabezpečení: schvalování, změna klíče a obnova"
description: "Role přístupových klíčů, jak se schvalují nebezpečné příkazy, co se stane při změně klíče organizace a co lze obnovit."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: cs
sourceHash: "603ffb0913a8a92e"
---

# Model zabezpečení: schvalování, změna klíče a obnova

Tato stránka popisuje přístupové klíče, které odemykají a schvalují, režimy schvalování nebezpečných příkazů, změnu klíče a obnovu. Širší model popisuje stránka [Model zabezpečení](/cs/docs/security-model).

## Role přístupových klíčů

| Role | Přístupový klíč | Účel |
|---|---|---|
| Odemykací klíč | Přístupový klíč s PRF: bezpečnostní klíč, telefon, iCloud Keychain, Správce hesel Google, 1Password | Otevírá konfiguraci |
| Schvalovací klíč | Libovolný přístupový klíč, včetně Bitwarden | Podepisuje schválení; konfiguraci nikdy neotevírá |

Ve výchozím nastavení zastává obě úlohy jeden přístupový klíč, pokud umí odemykat. Člen nebo organizace mohou vyžadovat samostatný schvalovací klíč. Každý člen uchovává obnovovací kód a druhý odemykací klíč.

## Schvalování

- **Bezpečný režim (výchozí).** Jedno potvrzení na každý nebezpečný příkaz. Každé schválení podepisuje právě tento příkaz a platí jednou.
- **Nebezpečně povolit.** Povoluje ho organizace (ve výchozím stavu je vypnuto). Člen si ho zapne na 15 minut až 8 hodin, po dobu zapnutí se zobrazuje banner a skončí, když se konfigurace zamkne.
- **Čeho se to netýká.** Grand repozitáře a odstraňování celých repozitářů vyžadují potvrzení i při zapnutém režimu Nebezpečně povolit a tento režim se nevztahuje na příkazy, které navrhne AI. AI se před některými kroky člena zeptá a jiné kroky mohou proběhnout bez dotazu.
- **Plánované rutiny.** Bezpečnostní kontroly, zálohy a kontroly stavu provádějí jen typy oprav, které správce předem schválil, a to na schválených strojích a repozitářích. Všechno ostatní čeká na člověka.

## Změna klíče

Změna klíče organizace má čtyři účinky:

1. Nový klíč dostane každý současný člen, jehož kód správce porovnal.
2. Každá konfigurace a její historie se přešifrují novým klíčem.
3. Vlastní tajný klíč serveru se nahradí.
4. Odebraní členové nedostanou nic.

Dva kódy se porovnávají po telefonu nebo osobně: správce zadá kód každého člena a každý člen zadá kód trezoru, než se nový klíč použije. Server neukazuje ani jeden z těchto kódů. Organizace může místo toho po změně klíče znovu pozvat všechny členy.

## Co lze obnovit

![Cesty odemknutí a obnovy](/img/security-unlock-recovery.svg)

| Situace | Obnova |
|---|---|
| Ztracené zařízení | Odemkněte druhým odemykacím klíčem a přidejte náhradu |
| Ztracené odemykací klíče | Odemkněte obnovovací sadou a zaregistrujte nový přístupový klíč |
| Ztracená sada | Vygenerujte ji znovu pomocí funkčního odemykacího klíče; starý výtisk přestane platit |
| Ztraceno vše | Vlastník nebo správce člena přidá znovu |
| Poslední držitel klíče ztratí vše | Obnovit nelze, proto vás žádáme o druhý odemykací klíč a druhého držitele klíče |
| Člen odebrán | Jeho klíče a tokeny zanikají ihned |

Server odmítne odstranění odemykacího klíče, odebrání člena i jeho odchod, pokud by poté zůstali méně než dva držitelé klíče a žádný obnovovací kód.

## Související

- [Model zabezpečení](/cs/docs/security-model)
- [Bezpečnostní upozornění](/cs/docs/security-advisories#approvals)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
