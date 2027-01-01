---
title: AGENTS.md Mall AI-assistentidele
description: Kopeeritav mall Claude Code'i, Cursori ja teiste AI-koodiassistentide seadistamiseks Rediacci infrastruktuuriga töötama.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: et
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

AI-koodiassistendid mõtlevad välja `rdc` lippe, mida pole olemas, ega oska hoidla nime masinaga seostada küsimata. Lühike juhendfail parandab mõlemad. Kleebi allolev plokk projekti `CLAUDE.md`, `.cursorrules` või mis tahes faili, mida tööriist loeb.

## Mall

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

## Kohandamine

1. Asenda `<machine>` ja `<repo>` päris nimedega.
2. Käivita `rdc repo list`, et loetleda hoidlad koos nende masinate ja GUID-idega.
3. Käivita `rdc machine status <machine>`, et kinnitada, et masin on kättesaadav.
4. Käivita `rdc --help-all`, et näha kõiki käske.

## Kust iga tööriist selle loeb

| Tööriist | Fail |
|---|---|
| Claude Code | `CLAUDE.md` projekti juurkataloogis |
| Cursor | `.cursorrules` projekti juurkataloogis |
| Cline | Süsteemipäring või projekti juhised |
| Windsurf | `.windsurfrules` projekti juurkataloogis |

## Seotud

- [Claude Code'i seadistus](/et/docs/ai-agents-claude-code)
- [JSON-väljundi viide](/et/docs/ai-agents-json-output)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
