---
title: "Kontrolné body a história"
description: "Čo ukladá kontrolný bod, ako čítať históriu a zmeny, ako sa vrátiť späť na novej kópii a čo každý kontrolný bod stojí vo vašom balíku."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: sk
sourceHash: "895d77c23b59d58b"
---

# Kontrolné body a história

**Kontrolný bod** je uložený stav celého repozitára: aplikácie, jej databázy a súborov spolu. `rdc repo commit` ho vytvorí v okamihu pri akejkoľvek veľkosti repozitára, pretože kontrolný bod zdieľa všetky nezmenené údaje s pracovnou kópiou. Kontrolné body dávajú prevádzkovateľovi alebo AI agentovi, ktorý preňho pracuje, históriu na čítanie, spôsob, ako zistiť, čo sa zmenilo, a bezpečnú cestu späť.

## Čo je kontrolný bod

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Pracovná kópia musí byť pripojená a môže bežať. Kontrolný bod zaznamená správu, autora, čas a svoj rodičovský kontrolný bod, takže kontrolné body tvoria históriu. Pracovná kópia pokračuje bez zmeny. Príkaz vypíše GUID kontrolného bodu a do lokálnej konfigurácie zaznamená, kde kontrolný bod je.

Kontrolný bod je iba na čítanie. Nedá sa pripojiť ani spustiť a nič ho neskôr nemôže zmeniť, preto je to spoľahlivé miesto na návrat. Ak ho chcete spustiť alebo upraviť, vytvorte jeho checkout ako novú kópiu (pozrite si [Návrat späť](#go-back)).

## Konzistentný ako po páde

Kontrolný bod bežiacej aplikácie je konzistentný ako po páde: obsahuje to, čo by na disku zostalo po náhlom výpadku prúdu. Databázy so žurnálom alebo write-ahead logom (PostgreSQL, MySQL, SQLite a väčšina ostatných) sa z takého stavu pri ďalšom štarte zotavia, ako po výpadku prúdu. Zápisy, ktoré sú ešte v pamäti aplikácie, v kontrolnom bode nie sú. Ak chcete úplne ustálený stav, pred commitom aplikáciu zastavte cez `rdc repo down`.

## Čítanie histórie

```bash
rdc repo log my-app:work
```

`log` vypíše kontrolné body pracovnej kópie od najnovšieho, pri každom so správou, autorom a časom. Číta iba záznamy histórie, takže nič neodomyká a zostáva rýchly, nech je kontrolných bodov koľkokoľvek.

## Zobrazenie zmien

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` vypíše súbory, ktoré boli medzi dvoma súvisiacimi stavmi pridané, zmenené, odstránené alebo premenované, napríklad medzi kontrolným bodom a pracovnou kópiou alebo medzi dvoma kontrolnými bodmi. Funguje bez čítania údajov repozitára, takže jeho náročnosť závisí od veľkosti zmeny, nie od veľkosti repozitára. `--content <path>` zobrazí riadkový rozdiel jedného textového súboru. Všetky prepínače opisuje [rdc repo diff](/sk/docs/repo-diff).

## Návrat späť

Návrat späť nikdy nič neprepíše. `checkout` skopíruje kontrolný bod do **novej** zapisovateľnej kópie a pracovná kópia aj každý kontrolný bod zostanú, ako boli:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Prvý argument je názov vetvy na pracovnej kópii (pozrite si [Názvy vetiev](#branch-names)) alebo, bez `--from`, celý GUID kontrolného bodu, ako ho vypisujú `rdc repo commit` a `rdc repo log`. Zapísaný ako `<guid>@<machine>` určuje aj stroj, ktorý kontrolný bod má. Novú kópiu spustite, skontrolujte a ponechajte alebo odstráňte. Keď má nahradiť produkciu, `rdc repo promote my-app:rollback-test` z nej urobí produkčný repozitár. Promote je deštruktívny, pretože nahrádza obsah produkcie, takže mení hlavný (grand) repozitár a vždy žiada schválenie, teda potvrdenie prístupovým kľúčom, keď je konfigurácia v [úložisku konfigurácií](/sk/docs/config-storage).

## Zlúčenie

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Zlučovanie je zámerne hrubé. Bez `--resolve` cieľ prevezme celý zdrojový stav. S `--resolve ours` alebo `--resolve theirs` pochádzajú súbory zmenené na jednej strane z tejto strany a súbory zmenené na oboch stranách sa preberú celé zo strany, ktorú určuje prepínač. Neexistuje zlučovanie po riadkoch ani značky konfliktov. Pozrite si [Zlúčenie a upratanie](/sk/docs/repo-branching-merge).

## Upratanie

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nič sa neodstraňuje automaticky: neexistuje žiadna politika uchovávania. Kontrolný bod zaberá na disku miesto iba za údaje, ktoré sa po ňom zmenili, ale tie sa sčítavajú, takže úložisko rastie s každým kontrolným bodom, kým nespustíte `gc`. `gc` odstráni kontrolné body, na ktoré neukazuje žiadny názov vetvy ani `HEAD`, a to iba s `--apply`. To, čo nahradilo povýšenie (promote), teda záznamy so štítkom `pre-promote-`, ponecháva bez zmeny.

## Názvy vetiev

```bash
rdc repo branch my-app:work --branch before-migration
```

Názov vetvy ukazuje na najnovší kontrolný bod pracovnej kópie, takže `checkout` ho môže použiť namiesto GUID. Názvy vetiev, `HEAD` a záznam minulých pozícií sú v lokálnej konfigurácii CLI, nie na stroji. Je to rovnaké rozdelenie, aké robí git medzi objektmi a referenciami. Pri odoslaní kontrolného bodu na iný stroj sa prenesie kontrolný bod, nie názvy jeho vetiev.

## Pre AI agentov

[Server MCP](/sk/docs/ai-agents-mcp) ponúka tie isté operácie ako nástroje: `repo_commit`, `repo_log`, `repo_diff` a `repo_checkout`. Agent môže pred rizikovým krokom vytvoriť kontrolný bod, prečítať si, čo jeho práca zmenila, a začať znova z kontrolného bodu na novej kópii bez zásahu do produkcie. Zmena produkčného repozitára zostáva zamietnutá, kým ju človek nepovolí, pozrite si [Bezpečnosť AI agentov](/sk/docs/ai-agents-safety).

## Čo stojí kontrolný bod

Každý kontrolný bod je nový repozitár s vlastnou licenciou a rovnako každý checkout.

- **S účtom** (účet Free alebo platený balík) každý kontrolný bod a každý checkout uberie jeden z nových serverov za mesiac, ktoré zahŕňa balík. Ich počet uvádzajú [limity balíkov](/sk/docs/subscription-licensing). Jeden kontrolný bod uberie presne jeden a neskoršie predĺženie jeho licencie žiadny.
- **Kontrolné body sa nezapočítavajú do limitu repozitárov.** Limit počíta iba pôvodné repozitáre, takže dlhá história balík nikdy neprekročí.
- **Bez účtu** (licencia Free) každý kontrolný bod a každý checkout použije jednu z 3 licencií Free, ktoré môže stroj mať naraz, pričom každá platí 48 hodín.

Viac kontrolných bodov je jeden z dôvodov na prechod na platený balík: väčší prídel nových serverov pokryje časté kontrolné body, napríklad jeden pred každým behom agenta.

**Súvisiace:** [Vetvenie ako v Gite](/sk/docs/repo-branching), [rdc repo diff](/sk/docs/repo-diff), [Tutoriál o vetvení](/sk/docs/tutorial-branching), [Bezpečnosť AI agentov](/sk/docs/ai-agents-safety).
