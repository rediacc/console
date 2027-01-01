---
title: Průvodce nastavením Claude Code
description: Postup krok za krokem, jak nastavit Claude Code pro samostatnou správu infrastruktury Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: cs
sourceHash: "3202010b720b586d"
---

Claude Code pracuje s Rediacc přes CLI `rdc`. Soubor v projektu mu jednou předá příkazy a pravidla. CLI pozná, že Claude Code je agent, a uplatní [pojistky pro agenty](/cs/docs/ai-agents-safety): citlivé změny vyžadují `--current`, `rdc config edit` je odmítnut a grand repozitáře zůstávají zavřené, dokud je člověk výslovně nepovolí.

## Nastavení

1. Nainstalujte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Zkopírujte [šablonu AGENTS.md](/cs/docs/agents-md-template) do kořene projektu jako `CLAUDE.md`.
3. Spusťte Claude Code v adresáři projektu. Při spuštění si přečte `CLAUDE.md` a drží ho jako kontext.

Minimální `CLAUDE.md` potřebuje běžné operace a tři pravidla:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Předem povolte příkazy jen pro čtení

Claude Code se před spuštěním `rdc` ptá na povolení. Pokud se u kontrol, které jen čtou, ptát nemá, povolte v nastavení Claude Code tyto vzory:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

`rdc repo up` a `rdc repo delete` na seznam nedávejte, aby se Claude Code ptal pokaždé.

## Příklady úloh

Kontrola stroje: zeptejte se na stav stroje `prod-1`. Claude Code spustí `rdc machine status prod-1 -o json` a přečte stroj, repozitáře, kontejnery a služby.

Nasazení repozitáře:

1. Požádejte o nasazení `mail` na `prod-1`.
2. Claude Code ukáže náhled pomocí `rdc repo up mail@prod-1 --dry-run -o json`.
3. Po schválení spustí `rdc repo up mail@prod-1 --yes`.

Diagnostika kontejneru, který není v pořádku:

1. Claude Code vypíše stavy kontejnerů pomocí `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Poslední logy přečte pomocí `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synchronizace souborů: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` ukáže náhled a stejný příkaz bez `--dry-run` soubory přenese.

## Tipy

- Claude Code běží bez terminálu, takže výstup je už ve formátu JSON a `-o json` je volitelné.
- Pomocí `rdc --help-all` Claude Code objeví všechny příkazy.
- `--fields` šetří kontext, když záleží jen na několika klíčích.
- Když není splněna vstupní podmínka, Claude Code předá uživateli příkaz z pole `next.options[].run` v chybě.

## Související

- [Bezpečnost a pojistky AI agentů](/cs/docs/ai-agents-safety)
- [Nastavení serveru MCP](/cs/docs/ai-agents-mcp)
- [Referenční popis výstupu JSON](/cs/docs/ai-agents-json-output)
