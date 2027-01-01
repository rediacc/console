---
title: "AGENTS.md-malli tekoälyavustajille"
description: "Valmis malli, jolla Claude Code, Cursor ja muut tekoälyavusteiset koodausvälineet määritetään toimimaan Rediacc-infrastruktuurin kanssa."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: fi
sourceHash: "de1d804c19fe0d7d"
---

Tekoälyavusteiset koodausvälineet keksivät `rdc`-valitsimia, joita ei ole olemassa, eivätkä ne osaa yhdistää säilön nimeä koneeseen kysymättä. Lyhyt ohjetiedosto korjaa molemmat. Liitä alla oleva lohko projektin tiedostoon `CLAUDE.md` tai `.cursorrules` tai siihen tiedostoon, jota väline lukee.

## Malli

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## Mukauta

1. Korvaa `<machine>` ja `<repo>` todellisilla nimillä.
2. Luetteloi säilöt koneineen ja GUID-tunnuksineen komennolla `rdc repo list`.
3. Varmista komennolla `rdc machine status <machine>`, että koneeseen saa yhteyden.
4. Näet kaikki komennot komennolla `rdc --help-all`.

## Mistä kukin väline lukee sen

| Väline | Tiedosto |
|---|---|
| Claude Code | `CLAUDE.md` projektin juuressa |
| Cursor | `.cursorrules` projektin juuressa |
| Cline | Järjestelmäkehote tai projektin ohjeet |
| Windsurf | `.windsurfrules` projektin juuressa |

## Aiheeseen liittyvää

- [Claude Coden käyttöönotto](/fi/docs/ai-agents-claude-code)
- [JSON-tulosteen viite](/fi/docs/ai-agents-json-output)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
