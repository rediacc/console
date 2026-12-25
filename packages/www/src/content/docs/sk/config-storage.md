---
title: Úložisko konfigurácií
description: Šifrovaná synchronizácia konfigurácií CLI medzi zariadeniami a členmi tímu s odomykacími kľúčmi, schvaľovaním a konfiguráciami pre jednotlivé tímy
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: sk
sourceHash: "1ee5ff3f323743c4"
---

# Úložisko konfigurácií

Úložisko konfigurácií udržiava konfigurácie CLI organizácie synchronizované medzi zariadeniami a členmi tímu. Konfigurácie sa šifrujú v zariadení ešte pred nahraním, takže server ukladá len šifrovaný text a nikdy nemá kľúč, ktorý by ich otvoril. Stránka [Zabezpečenie](/sk/docs/config-storage-security) uvádza, pred čím to chráni a pred čím nie.

## Ako to funguje

- **Kľúč organizácie.** Predvolene jeden kľúč šifruje konfigurácie všetkých tímov. Každý člen má jeho zapečatenú kópiu.
- **Spôsoby odomknutia.** Odomykací kľúč, čo je prístupový kľúč, ktorý otvára trezor, alebo kód na obnovenie. Konfiguráciu otvorí ktorýkoľvek z nich.
- **Schvaľovacie kľúče.** Ľubovoľný prístupový kľúč. Podpisuje nebezpečné príkazy a konfiguráciu nikdy neotvára.

Odomyká sa samostatne na každom zariadení. Po jednom odomknutí nevyžaduje bežná práca s CLI potvrdenie prístupovým kľúčom.

## Nastavenie

Predpoklady: dvojfaktorové overenie v účte, poskytovateľ prístupových kľúčov s podporou PRF (alebo telefón cez QR kód) a Chrome 133+, Edge 133+, Firefox 130+ alebo Safari 17+.

1. V nastaveniach portálu otvorte **Trezor** a kliknite na **Nastaviť trezor**.
2. Zaregistrujte odomykací kľúč a kliknite na **Vytvoriť úložisko konfigurácií**.
3. Uložte si **súpravu na obnovenie**. Bez nej sa nastavenie nedokončí.
4. Pridajte druhý odomykací kľúč, aby vás strata jedného zariadenia nezablokovala.
5. Pripojte CLI:

```bash
rdc vault enable
```

Príkaz vypíše odkaz a párovací kód. Otvorte odkaz v prehliadači prihlásenom do toho istého účtu, potvrďte kód a odomknite. Podrobnosti sú na stránke [Registrácia a synchronizácia úložiska konfigurácií](/sk/docs/config-storage-sync).

## Odomykacie a schvaľovacie kľúče

Predvolene robí obe úlohy jeden prístupový kľúč, ak dokáže odomykať. Člen alebo celá organizácia môže vyžadovať samostatný schvaľovací kľúč. Kompatibilitu prístupových kľúčov a súpravu na obnovenie opisuje stránka [Kľúče a obnova](/sk/docs/config-storage-keys).

## Schvaľovanie

Nebezpečný príkaz mení alebo odstraňuje údaje na stroji alebo v repozitári.

- **Bezpečný režim (predvolený).** Každý nebezpečný príkaz vyžaduje jedno potvrdenie schvaľovacím kľúčom, ktoré platí pre tento príkaz raz.
- **Rizikové povolenie.** Predvolene vypnuté. Vlastník alebo správca ho povolí pre organizáciu a člen si ho potom zapne na 15 minút až 8 hodín. Kým neskončí, zobrazuje sa banner.
- **Nevzťahuje sa.** Zmeny hlavných (grand) repozitárov a odstránenie celého repozitára vyžadujú schválenie aj vtedy, keď je Rizikové povolenie zapnuté, a Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI. AI sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky.

## Konfigurácie pre tímy

Nastavenie organizácie určuje, koľko konfigurácií môže mať tím. Vlastník alebo správca ho mení na stránke Trezor po potvrdení svojej totožnosti.

| Nastavenie | Správanie |
|---|---|
| **Jedna** (predvolené) | Každý tím má jednu konfiguráciu. |
| **Viac** | Tím môže mať viac ako jednu. |

- Organizácie, ktoré už mali pre tím viac konfigurácií, začínajú s nastavením **Viac**. Prepnutie späť na **Jedna** sa odmietne, kým niektorý tím má viac ako jednu.
- Prvá konfigurácia tímu je jeho **predvolená** a konzola ju otvára. Po odstránení predvolenej sa predvolenou stane najstaršia zostávajúca konfigurácia tímu.
- Pri nastavení **Jedna** ponúkne `rdc vault enable` v tíme, ktorý už konfiguráciu má, pripojenie k nej. Bez terminálu skončí s chybou, ktorá uvádza ID konfigurácie. Ak sa chcete pripojiť, spustite ho znova s `--config-id <id>`.

## Pomenovanie konfigurácií

Konfigurácia môže mať názov, napríklad `prod-eu`. Názov sa pred nahraním šifruje v prehliadači alebo v CLI, takže server ukladá len šifrovaný text a nikdy ho nečíta. Názvy sú v rámci tímu jedinečné, porovnávajú sa bez ohľadu na veľkosť písmen a nadbytočné medzery a majú 1 až 64 znakov. Konfigurácia bez názvu zobrazuje svoje krátke ID.

```bash
rdc vault enable --name prod-eu
```

- **Existujúci názov.** CLI sa bez výzvy pripojí ku konfigurácii s týmto názvom v tíme.
- **Nový názov.** CLI vytvorí konfiguráciu s týmto názvom.
- **Obsadený názov.** Príkaz skončí a uvedie ID existujúcej konfigurácie. Vyberte iný názov alebo sa pripojte pomocou `--config-id <id>`.
- **Predvolene.** Bez `--name` sa použije názov lokálnej konfigurácie.

V portáli tlačidlo **Pomenovať** priradí názov nepomenovanej konfigurácii a premenovanie ho zmení. Zmena kľúča znova zašifruje všetky názvy.

## Zmeny od iných členov

Keď iný člen odošle zmenu, portál sa o novej verzii dozvie do piatich minút alebo ihneď po návrate do okna a každý čitateľ vidí, kto ju zapísal.

- **Vyskakovacie oznámenie.** Odomknutý portál sám načíta novšiu verziu a zobrazí oznámenie, napríklad `v43 by <name>, 2 min ago: machines/x changed`, s prvými dvoma zmenenými cestami a počtom ostatných.
- **Zamknutý portál.** Zamknutý portál nič nenačíta a pre každú verziu raz zobrazí `Config changed (v43 by <name>). Unlock to load.`.
- **Zlúčenie v editore.** Editor konfigurácie nikdy neprepíše neuložené zmeny. Zobrazí banner, že existuje novšia verzia, a zlúči ju pri uložení: úpravy rôznych polí sa spoja a pole zmenené na oboch stranách sa vypíše, aby ste v každom riadku mohli ponechať svoju úpravu alebo prevziať druhú verziu. Uložiť sa nedá, kým nevyberiete verziu v každom riadku a výsledok neprejde kontrolou schémy.
- **CLI.** `rdc vault status` zobrazí verziu v cache a verziu na serveri spolu s tým, kto a kedy ju zapísal. Bez pripojenia vypíše `serverVersion: unknown`. Ak odoslanie po troch pokusoch stále naráža na konflikt, uvedie verziu na serveri a autora a odkáže na `rdc vault refresh`.

## Izolácia tímov

Prechod na samostatný trezor pre každý tím nie je v tejto verzii dostupný.

Vlastník organizácie môže dať každému tímu vlastné úložisko konfigurácií a kľúč. Vlastník to potvrdí prístupovým kľúčom a potom nechá stránku otvorenú, kým prehliadač presunie všetky uložené verzie konfigurácií každého tímu pod nový kľúč tímu. Na konci sa raz zobrazí súprava na obnovenie, ktorá otvára každé nové úložisko. Kto mal kľúč organizácie pred zmenou, ten ho má stále, takže to, čo už získal, zostáva preňho čitateľné. Izolácia chráni to, čo sa zapíše potom.

## Zatiaľ nedostupné

Výber inej predvolenej konfigurácie v portáli zatiaľ nie je možný. Kým nezapnete izoláciu tímov, konfigurácie všetkých tímov používajú jeden kľúč organizácie a rozdelenie podľa tímov je riadenie prístupu na strane servera, nie kryptografická izolácia.

## Súvisiace

- [Kľúče a obnova úložiska konfigurácií](/sk/docs/config-storage-keys), prístupové kľúče, súprava na obnovenie, členovia a zmena kľúča
- [Registrácia a synchronizácia úložiska konfigurácií](/sk/docs/config-storage-sync), registrácia stroja bez obrazovky, čítanie bez pripojenia, verzie
- [Zabezpečenie úložiska konfigurácií](/sk/docs/config-storage-security), ochrana, obmedzenia a riešenie problémov
- [Bezpečnostný model](/sk/docs/security-model), kto čo vidí
- [Webová konzola](/sk/docs/web-console), odomykanie v prehliadači
