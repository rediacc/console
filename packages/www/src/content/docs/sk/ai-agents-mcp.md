---
title: Nastavenie servera MCP
description: Pripojte AI agentov k infraštruktúre Rediacc pomocou servera Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: sk
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) umožňuje AI agentovi volať operácie `rdc` ako nástroje namiesto písania príkazov v shelli. Rediacc ponúka dva servery MCP, ktoré čerpajú z jedného registra nástrojov: lokálny server, ktorý beží na počítači používateľa, a vzdialený server, ktorý obsluhuje jedno povolenie na agenta.

| Server | Prenos | Spúšťa sa cez | Nástroje |
|---|---|---|---|
| Lokálny | stdio | `rdc mcp serve`, spúšťa ho agent | Všetky nástroje |
| Vzdialený | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Všetky okrem [nástrojov iba pre lokálny server](/sk/docs/ai-agents-mcp-tools#local-only-tools) |

Lokálny server potrebuje nainštalovaný `rdc` a v jeho konfigurácii aspoň jeden stroj. Vzdialený server potrebuje povolenie pre konfiguráciu.

## Lokálny server

`rdc mcp serve` spustí server MCP cez stdio. Agent ho spúšťa ako podproces a každé volanie nástroja spustí zodpovedajúci príkaz `rdc` s existujúcou konfiguráciou a kľúčmi SSH. Medzi volaniami sa nič neuchováva.

### Claude Code

1. Pridajte server do súboru `.mcp.json` v projekte:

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

2. Ak chcete použiť pomenovanú konfiguráciu, pridajte do `args` hodnoty `"--config", "production"`.
3. Reštartujte Claude Code, aby server načítal.

### Cursor

1. Otvorte Settings, potom MCP Servers a potom Add Server.
2. Ako názov nastavte `rdc`, ako príkaz `rdc mcp serve` a ako prenos stdio.

### Voľby

| Voľba | Predvolená hodnota | Popis |
|--------|---------|-------------|
| `--config <name>` | Predvolená konfigurácia | Pomenovaná konfigurácia pre každý príkaz |
| `--timeout <ms>` | `120000` | Časový limit príkazu v milisekundách |

Príkaz, ktorý tento limit prekročí, vráti identifikátor úlohy. Agent ju potom sleduje pomocou `job_wait` a `job_logs`, kým sa neskončí.

## Vzdialený server

V každom regióne beží jeden server MCP. Každý agent sa pripája na URL jedného povolenia, ktoré určuje konfiguráciu, dobu platnosti a rozsah: režim iba na čítanie, zoznam povolených nástrojov a vzory názvov strojov a repozitárov. Interaktívni klienti, napríklad claude.ai, sa prihlasujú cez OAuth a agenti bez rozhrania posielajú bearer token agenta. Prihlasovacie údaje, platnosť tokenov, regióny a limity počtu požiadaviek opisuje stránka [Vzdialený server MCP](/sk/docs/ai-agents-mcp-remote).

## Nástroje

[Referencia nástrojov](/sk/docs/ai-agents-mcp-tools) uvádza každý nástroj s popisom a s informáciou, či je deštruktívny, a obsahuje aj príklady konverzácií.

Keď sa agent pripojí, server mu pošle krátky úvod: čo je originál a čo fork, čo toto pripojenie smie a čo robiť po odmietnutí. Nástroj `help` prehľadáva všetky príkazy `rdc` a anglickú dokumentáciu. Odpovie presným príkazovým riadkom, nástrojom, ktorý ho spustí, ak taký existuje, a stránkou dokumentácie. Má ho každé pripojenie a nič nemení.

Niektoré aplikácie AI načítajú všetky nástroje servera naraz. Pre ne pri vytváraní povolenia zvoľte **Doplniť 20 najdôležitejších nástrojov**. Aplikácie, ktoré si nástroje vyhľadávajú podľa potreby, fungujú najlepšie s úplným zoznamom.

Odmietnuté volanie povie, čo chýba, a ak môže niečo urobiť človek, uvedie príkaz alebo stránku.

## Bezpečnosť

Hlavné (grand), teda pôvodné repozitáre zostávajú pre agenta neprístupné, pokiaľ ich človek pred spustením agenta výslovne nepovolí, a to iba tam, kde to povoľujú pravidlá organizácie. Forky takéto povolenie nepotrebujú.

1. Pred spustením agenta, ktorý hostí server, exportujte povolenie v termináli:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Spustite agenta z toho istého terminálu.

Premenná, ktorú agent nastaví počas relácie, sa neberie do úvahy. Tajomstvá jednotlivých repozitárov možno cez MCP čítať ako odtlačky, ale nikdy ich nemožno zapisovať: agent odovzdá človeku príkaz z poľa `next.options[].run` v chybovej odpovedi. Pozrite si [Bezpečnosť AI agentov](/sk/docs/ai-agents-safety) a [Tajomstvá repozitára](/sk/docs/repositories-secrets).

Text, ktorý agent číta, napríklad súbor alebo log, môže obsahovať pokyn, ktorý napísal niekto iný. Vo forku ho agent môže splniť bez toho, aby sa niekto pýtal človeka, a fork obsahuje kópiu údajov originálu. Pre agenta, ktorý číta súbory z nedôveryhodného zdroja, použite vzdialený server s povolením iba na čítanie. Ten odmietne každú zmenu a agent nemôže v repozitári spustiť vlastný príkaz. Môže spustiť kontrolu stavu, ktorú má samotný repozitár.

## Súvisiace

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Návod na nastavenie Claude Code](/sk/docs/ai-agents-claude-code)
- [Referencia výstupu JSON](/sk/docs/ai-agents-json-output)
