---
title: Opsætning af Claude Code
description: Trin-for-trin vejledning i at konfigurere Claude Code til selvstændig administration af Rediacc-infrastruktur.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: da
sourceHash: "3202010b720b586d"
---

Claude Code arbejder med Rediacc via CLI'en `rdc`. En projektfil giver den kommandoerne og reglerne én gang for alle, og CLI'en genkender Claude Code som en agent og anvender [værnene for agenter](/da/docs/ai-agents-safety): følsomme ændringer kræver `--current`, `rdc config edit` afvises, og grand-repositories forbliver lukkede, medmindre et menneske giver adgang.

## Opsætning

1. Installer CLI'en: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopiér [AGENTS.md-skabelonen](/da/docs/agents-md-template) til projektets rod som `CLAUDE.md`.
3. Start Claude Code i projektmappen. Den læser `CLAUDE.md` ved opstart og beholder den som kontekst.

En minimal `CLAUDE.md` skal have de almindelige handlinger og tre regler:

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

## Forhåndsgodkend skrivebeskyttede kommandoer

Claude Code spørger om lov, før den kører `rdc`. Hvis du vil slippe for spørgsmålet ved kontroller, der kun læser, så tillad disse mønstre i indstillingerne for Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Lad `rdc repo up` og `rdc repo delete` stå uden for listen, så Claude Code spørger hver gang.

## Eksempler på opgaver

Kontrollér en maskine: spørg om status for `prod-1`. Claude Code kører `rdc machine status prod-1 -o json` og læser maskinen, repositories, containere og tjenester.

Udrul et repository:

1. Bed om at få udrullet `mail` til `prod-1`.
2. Claude Code viser en forhåndsvisning med `rdc repo up mail@prod-1 --dry-run -o json`.
3. Efter godkendelse kører den `rdc repo up mail@prod-1 --yes`.

Find fejlen i en usund container:

1. Claude Code viser containernes tilstand med `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Den læser de seneste loglinjer med `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synkroniser filer: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` viser en forhåndsvisning, og den samme kommando uden `--dry-run` overfører.

## Tips

- Claude Code kører uden en terminal, så outputtet er allerede JSON, og `-o json` er valgfrit.
- Med `rdc --help-all` kan Claude Code finde alle kommandoer.
- `--fields` holder forbruget af kontekst nede, når kun nogle få nøgler har betydning.
- Når en forudsætning ikke er opfyldt, giver Claude Code brugeren kommandoen fra fejlens felt `next.options[].run`.

## Relateret

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [Opsætning af MCP-serveren](/da/docs/ai-agents-mcp)
- [Reference for JSON-output](/da/docs/ai-agents-json-output)
