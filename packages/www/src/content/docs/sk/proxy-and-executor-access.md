---
title: Prístup vykonávača a priepustky strojov
description: Ako sa ľudia a príkazová služba dostávajú k strojom a ako obmedziť adresy, z ktorých sa môžu pripájať kľúče SSH
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: sk
sourceHash: "2db6e84fc71217bb"
---

# Prístup vykonávača a priepustky strojov

Ľudia a príkazová služba sa dostávajú k strojom pomocou krátkodobých priepustiek a organizácia môže obmedziť sieťové adresy, z ktorých sa môže pripájať každý kľúč SSH. Model vykonávania opisuje stránka [Proxy a vykonávač](/sk/docs/proxy-and-executor).

## Priepustky strojov

Priepustka stroja je certifikát SSH, ktorý platí približne 8 hodín. Podpisuje ho autorita, ktorú majú v rukách správcovia organizácie. Stroje dôverujú autorite, nie jednotlivým kľúčom. Odobratý člen stratí prístup k strojom, keď priepustka vyprší, alebo ihneď po núdzovom zablokovaní prístupu.

## Zaznamenanie identity stroja

Príkazová služba sa pripája iba k strojom so zaznamenaným hostiteľským kľúčom. Zmenený hostiteľský kľúč odmieta, kým správca nepotvrdí nový.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` ukáže výsledok skenovania bez zaznamenania. Webová konzola ponúka ten istý krok a zobrazí odtlačok na potvrdenie.

## Obmedzenie zdrojových adries

Sekcia `access` v konfigurácii obsahuje povolené rozsahy IPv4 a IPv6 pre kľúče SSH, nastavené pre celú konfiguráciu, pre jednotlivý kľúč alebo pre jednotlivý stroj. Stroj potom prijme kľúč iba z adries, z ktorých sa pripája jeho vykonávač.

1. Zaregistrujte kľúč s rozsahmi hosťovaného vykonávača:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Tieto dva rozsahy sú pozorované odchádzajúce rozsahy hosťovaného vykonávača, nie zverejnený zoznam, preto sa môžu zmeniť.

2. Priraďte kľúč k stroju:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` a `--clear-ranges` upravujú rozsahy pre daný stroj.

3. Zobrazte náhľad a potom zapíšte prístupové riadky na stroj:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Platné riadky si prečítate príkazom `rdc machine access show <machine>`.

`machine setup` prístupové riadky znova uplatní, takže prebudovaný stroj získa obmedzenia späť.

## Odmietnuté zápisy

| Chyba | Význam | Čo urobiť |
|---|---|---|
| `ACCESS_LOCKOUT` | Zápis by zablokoval aktuálnu reláciu SSH, pretože jej adresa je mimo rozsahov používaného kľúča. Nič sa nezapíše. | Pridajte aktuálnu adresu do rozsahov alebo zapíšte z povolenej adresy |
| `ACCESS_FILE_CHANGED` | Súbor sa na stroji medzitým zmenil. Nič sa neuplatnilo. | Zopakujte zápis |

## Súvisiace

- [Proxy a vykonávač](/sk/docs/proxy-and-executor)
- [Bezpečnostný model](/sk/docs/security-model)
- [Webová konzola](/sk/docs/web-console)
