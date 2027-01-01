---
title: "Návod na nastavenie Claude Code"
description: "Postup krok za krokom, ako nastaviť Claude Code na autonómnu správu infraštruktúry Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: sk
sourceHash: "3202010b720b586d"
---

Claude Code pracuje s Rediacc cez CLI `rdc`. Súbor projektu mu raz odovzdá príkazy a pravidlá a CLI rozpozná Claude Code ako agenta a uplatní [poistky pre agentov](/sk/docs/ai-agents-safety): citlivé zmeny vyžadujú `--current`, `rdc config edit` sa odmietne a hlavné (grand) repozitáre zostávajú zatvorené, kým to človek nepovolí.

## Nastavenie

1. Nainštalujte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Skopírujte [šablónu AGENTS.md](/sk/docs/agents-md-template) do koreňového priečinka projektu ako `CLAUDE.md`.
3. Spustite Claude Code v priečinku projektu. Pri štarte prečíta `CLAUDE.md` a ponechá ho ako kontext.

Minimálny `CLAUDE.md` potrebuje bežné operácie a tri pravidlá:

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

## Vopred povolené príkazy na čítanie

Claude Code si pred spustením `rdc` pýta povolenie. Ak chcete túto výzvu pri kontrolách, ktoré iba čítajú, preskočiť, povoľte v nastaveniach Claude Code tieto vzory:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Príkazy `rdc repo up` a `rdc repo delete` do zoznamu nepridávajte, aby sa Claude Code zakaždým opýtal.

## Príklady úloh

Kontrola stroja: požiadajte o stav stroja `prod-1`. Claude Code spustí `rdc machine status prod-1 -o json` a prečíta stroj, repozitáre, kontajnery a služby.

Nasadenie repozitára:

1. Požiadajte o nasadenie `mail` na `prod-1`.
2. Claude Code si pozrie náhľad príkazom `rdc repo up mail@prod-1 --dry-run -o json`.
3. Po schválení spustí `rdc repo up mail@prod-1 --yes`.

Diagnostika kontajnera, ktorý nie je v poriadku:

1. Claude Code vypíše stavy kontajnerov príkazom `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Nedávne záznamy prečíta príkazom `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synchronizácia súborov: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` zobrazí náhľad a ten istý príkaz bez `--dry-run` súbory prenesie.

## Tipy

- Claude Code beží bez terminálu, takže výstup je už vo formáte JSON a `-o json` je voliteľné.
- `rdc --help-all` umožní Claude Code objaviť všetky príkazy.
- `--fields` šetrí kontext, keď sú dôležité iba niektoré kľúče.
- Keď nie je splnená podmienka, Claude Code odovzdá používateľovi príkaz z poľa `next.options[].run` v chybe.

## Súvisiace

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Nastavenie servera MCP](/sk/docs/ai-agents-mcp)
- [Referencia výstupu JSON](/sk/docs/ai-agents-json-output)
