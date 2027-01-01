---
title: Auditný záznam akcií AI agentov
description: Čítajte a overujte lokálny auditný záznam odolný proti manipulácii, ktorý zapisuje každú zmenu konfigurácie, odmietnutie a odhalenie cez rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: sk
sourceHash: "e4ad9668090b51c9"
---

Každá zmena konfigurácie, každé odmietnutie a každé povolenie `--reveal` cez `rdc` zapíše jeden riadok do lokálneho auditného záznamu. Každý riadok obsahuje hash predchádzajúceho riadka, takže úprava alebo odstránenie ktoréhokoľvek riadka preruší reťaz pre všetky riadky po ňom. Záznam nikdy neobsahuje hodnoty tajomstiev, preto ho možno bezpečne poskytnúť bezpečnostnému kontrolórovi alebo priložiť k hláseniu chyby. Reťaz má jedno obmedzenie: záznam je súbor v počítači, na ktorom beží `rdc`, takže kto tento počítač ovláda, mohol by stále nahradiť celý súbor.

## Čo obsahuje riadok

Každý riadok je JSON s časom, pôvodcom (`human`, alebo `agent` so signálmi, podľa ktorých bol rozpoznaný), príkazom, dotknutými cestami v konfigurácii, výsledkom a hashom predchádzajúceho riadka. Výsledok je `ok`, `refused` (s dôvodom) alebo `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Záznam je uložený v konfiguračnom priečinku Rediacc daného používateľa, čítať ho môže len tento používateľ a rotuje sa pri 10 MB. V organizáciách, ktoré používajú šifrované úložisko konfigurácií, vedie server druhú reťaz pre každú organizáciu a deň.

## Čítanie záznamu

1. Vypíšte nedávne položky: `rdc config audit log --since 24h`.
2. Zúžte výpis podľa cesty: `rdc config audit log --path '/credentials/*'`.
3. Zobrazte len akcie agentov: `rdc config audit log --actor agent`.
4. Sledujte nové položky naživo: `rdc config audit tail` (zastavíte ho klávesmi Ctrl+C).

## Overenie reťaze

Spustite `rdc config audit verify`. Oznámi buď, že reťaz je neporušená v N položkách, alebo prvý riadok, v ktorom bol súbor upravený alebo poškodený.

## Čo záznam nikdy neobsahuje

- Hodnoty tajomstiev v čitateľnej podobe, prístupové frázy, tokeny a kľúče SSH.
- Staré a nové hodnoty pri neúspešnej kontrole `--current`. Zobrazí sa len 8-znaková predpona odtlačku.

## Súvisiace

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Tajomstvá, maskovanie a forky pre AI agentov](/sk/docs/ai-agents-safety-secrets)
- [Bezpečnostný model](/sk/docs/security-model)
