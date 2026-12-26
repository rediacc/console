---
title: Auditní log akcí AI agentů
description: Čtěte a ověřujte místní auditní log odolný proti nepozorované manipulaci, který zaznamenává každou změnu konfigurace, odmítnutí a odhalení provedené přes rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: cs
sourceHash: "e4ad9668090b51c9"
---

Každá změna konfigurace, každé odmítnutí a každé povolené `--reveal` provedené přes `rdc` zapíše jeden řádek do místního auditního logu. Každý řádek nese hash řádku před ním, takže úprava nebo odstranění kteréhokoli řádku přeruší řetězec pro všechny následující. Log nikdy neobsahuje hodnoty tajných údajů, a proto ho můžete bezpečně sdílet s bezpečnostním auditorem nebo přiložit k hlášení chyby. Řetězec má svou mez: log je soubor na počítači, na kterém běží `rdc`, takže kdo má ten počítač pod kontrolou, mohl by i tak nahradit celý soubor.

## Co řádek zaznamenává

Každý řádek je JSON s časem, původcem (`human`, nebo `agent` se signály, podle nichž byl rozpoznán), příkazem, dotčenými cestami v konfiguraci, výsledkem a hashem předchozího řádku. Výsledek je `ok`, `refused` (s důvodem) nebo `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Log leží v uživatelově konfiguračním adresáři Rediacc, číst ho může jen tento uživatel a rotuje při velikosti 10 MB. Organizacím, které používají šifrované úložiště konfigurací, vede server druhý řetězec pro každou organizaci a den.

## Čtení logu

1. Vypište poslední záznamy: `rdc config audit log --since 24h`.
2. Zužte výpis podle cesty: `rdc config audit log --path '/credentials/*'`.
3. Zobrazte jen akce agentů: `rdc config audit log --actor agent`.
4. Sledujte nové záznamy živě: `rdc config audit tail` (ukončíte ho klávesami Ctrl+C).

## Ověření řetězce

Spusťte `rdc config audit verify`. Ohlásí buď, že řetězec je neporušený v rozsahu N záznamů, nebo první řádek, kde byl soubor upraven či poškozen.

## Co log nikdy neobsahuje

- Tajné hodnoty v čitelné podobě, heslové fráze, tokeny a klíče SSH.
- Starou a novou hodnotu neúspěšné kontroly `--current`. Objeví se jen prvních 8 znaků otisku.

## Související

- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
- [Tajné údaje, skrývání hodnot a forky](/cs/docs/ai-agents-safety-secrets)
- [Model zabezpečení](/cs/docs/security-model)
