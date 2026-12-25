---
title: Konfigurationsguide för Claude Code
description: Så konfigurerar du Claude Code steg för steg så att den sköter Rediacc-infrastruktur på egen hand.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: sv
sourceHash: "3202010b720b586d"
---

Claude Code arbetar med Rediacc genom CLI:t `rdc`. En projektfil ger den kommandona och reglerna en gång för alla, och CLI:t känner igen Claude Code som en agent och tillämpar [spärrarna för agenter](/sv/docs/ai-agents-safety): känsliga ändringar kräver `--current`, `rdc config edit` nekas och grand-repositoryn är stängda om inte en människa tillåter det.

## Konfigurera

1. Installera CLI:t: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopiera [AGENTS.md-mallen](/sv/docs/agents-md-template) till projektets rot som `CLAUDE.md`.
3. Starta Claude Code i projektkatalogen. Den läser `CLAUDE.md` vid start och har den kvar som kontext.

En minimal `CLAUDE.md` behöver de vanliga åtgärderna och tre regler:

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

## Godkänn kommandon som bara läser i förväg

Claude Code frågar om lov innan den kör `rdc`. Vill du slippa frågan vid kontroller som bara läser tillåter du de här mönstren i inställningarna för Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Ta inte med `rdc repo up` och `rdc repo delete`, så att Claude Code frågar varje gång.

## Exempel på uppgifter

Kontrollera en maskin: fråga efter statusen för `prod-1`. Claude Code kör `rdc machine status prod-1 -o json` och läser maskinen, repositoryn, containrar och tjänster.

Driftsätt ett repository:

1. Be den driftsätta `mail` på `prod-1`.
2. Claude Code förhandsgranskar med `rdc repo up mail@prod-1 --dry-run -o json`.
3. Efter ditt godkännande kör den `rdc repo up mail@prod-1 --yes`.

Felsök en container som inte är frisk:

1. Claude Code listar containrarnas tillstånd med `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Den läser de senaste loggarna med `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synkronisera filer: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` förhandsgranskar, och samma kommando utan `--dry-run` överför.

## Tips

- Claude Code körs utan terminal, så utdata är redan JSON och `-o json` behövs inte.
- Med `rdc --help-all` kan Claude Code upptäcka alla kommandon.
- `--fields` håller nere kontextanvändningen när bara några nycklar är intressanta.
- När ett förhandsvillkor inte är uppfyllt visar Claude Code användaren kommandot i felets fält `next.options[].run`.

## Relaterat

- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [Konfigurera MCP-servern](/sv/docs/ai-agents-mcp)
- [Referens för JSON-utdata](/sv/docs/ai-agents-json-output)
