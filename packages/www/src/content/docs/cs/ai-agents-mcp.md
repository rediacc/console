---
title: Nastavení serveru MCP
description: Připojte AI agenty k infrastruktuře Rediacc pomocí serveru Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: cs
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) umožňuje AI agentovi volat operace `rdc` jako nástroje místo psaní příkazů v shellu. Rediacc nabízí dva servery MCP z jednoho registru nástrojů: místní server, který běží na počítači uživatele, a vzdálený server, který každému agentovi poskytuje jedno udělené oprávnění.

| Server | Přenos | Spouští se | Nástroje |
|---|---|---|---|
| Místní | stdio | `rdc mcp serve`, spouští ho agent | Všechny nástroje |
| Vzdálený | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Všechny kromě [nástrojů jen pro místní server](/cs/docs/ai-agents-mcp-tools#local-only-tools) |

Místní server potřebuje nainstalovaný `rdc` s alespoň jedním nastaveným strojem. Vzdálený server potřebuje udělené oprávnění ke konfiguraci.

## Místní server

`rdc mcp serve` spustí server MCP přes stdio. Agent ho spouští jako podproces a každé volání nástroje spustí odpovídající příkaz `rdc` se stávající konfigurací a klíči SSH. Mezi voláními se nic neuchovává.

### Claude Code

1. Přidejte server do souboru `.mcp.json` v projektu:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Chcete-li použít pojmenovanou konfiguraci, přidejte do `args` hodnoty `"--config", "production"`.
3. Restartujte Claude Code, aby server načetl.

### Cursor

1. Otevřete Settings, pak MCP Servers a pak Add Server.
2. Nastavte název `rdc`, příkaz `rdc mcp serve` a přenos stdio.

### Volby

| Volba | Výchozí hodnota | Popis |
|--------|---------|-------------|
| `--config <name>` | Výchozí konfigurace | Pojmenovaná konfigurace pro každý příkaz |
| `--timeout <ms>` | `120000` | Časový limit příkazu v milisekundách |

Příkaz, který běží déle než jeho časový limit, vrátí odkaz na úlohu. Agent ji sleduje pomocí `job_wait` a `job_logs`, dokud neskončí.

## Vzdálený server

V každém regionu běží jeden server MCP. Každý agent se připojuje na URL jednoho uděleného oprávnění, které určuje konfiguraci, dobu platnosti a rozsah: příznak jen pro čtení, seznam povolených nástrojů a vzory názvů strojů a repozitářů. Interaktivní klienti, například claude.ai, se přihlašují přes OAuth a agenti bez uživatelského rozhraní posílají bearer token agenta. Přihlašovací údaje, doby platnosti tokenů, regiony a omezení počtu požadavků popisuje [Vzdálený server MCP](/cs/docs/ai-agents-mcp-remote).

## Nástroje

[Referenční popis nástrojů](/cs/docs/ai-agents-mcp-tools) uvádí u každého nástroje popis a to, zda je destruktivní, spolu s příklady konverzací.

Když se agent připojí, server mu pošle krátký úvod: co je originál a co fork, co toto připojení smí a co dělat po odmítnutí. Nástroj `help` prohledává všechny příkazy `rdc` a anglickou dokumentaci. Odpoví přesným příkazovým řádkem, nástrojem, který ho spustí, pokud takový existuje, a stránkou dokumentace. Tento nástroj má každé připojení a nic se jím nemění.

Některé aplikace AI načítají všechny nástroje serveru najednou. Pro ně při vytváření oprávnění zvolte **Vyplnit 20 nejdůležitějších nástrojů**. Aplikace, které si nástroje vyhledávají podle potřeby, fungují nejlépe s úplným seznamem.

Odmítnuté volání řekne, co chybí, a pokud může něco udělat člověk, uvede příkaz nebo stránku.

## Bezpečnost

Grand (původní) repozitáře zůstávají agentovi uzavřené, dokud je člověk před spuštěním agenta výslovně nepovolí. Povolit je lze jen tam, kde to dovolují pravidla organizace. Forky žádné povolení nepotřebují.

1. Před spuštěním agenta, který server hostí, nastavte povolení v terminálu:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Spusťte agenta ze stejného terminálu.

Proměnná, kterou nastaví sám agent během relace, se nepočítá. Tajné údaje repozitáře lze přes MCP číst jako otisky (digest), ale nikdy zapisovat: agent předá člověku příkaz z pole `next.options[].run` v chybě. Viz [Bezpečnost AI agentů](/cs/docs/ai-agents-safety) a [Tajné údaje repozitáře](/cs/docs/repositories-secrets).

Text, který agent čte, například soubor nebo log, může obsahovat pokyn, který napsal někdo jiný. Ve forku ho agent může splnit, aniž by se kdokoli ptal člověka, a fork obsahuje kopii dat originálu. Pro agenta, který čte soubory z nedůvěryhodného zdroje, použijte vzdálený server s oprávněním jen pro čtení. Ten odmítne každou změnu a agent nemůže v repozitáři spustit vlastní příkaz. Může spustit kontrolu stavu, kterou má samotný repozitář.

## Související

- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
- [Průvodce nastavením Claude Code](/cs/docs/ai-agents-claude-code)
- [Referenční popis výstupu JSON](/cs/docs/ai-agents-json-output)
