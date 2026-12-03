---
title: Template AGENTS.md per assistenti AI
description: Template da copiare e incollare per configurare Claude Code, Cursor e altri assistenti AI di programmazione affinché lavorino con l'infrastruttura Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: it
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Gli assistenti AI di programmazione inventano flag di `rdc` che non esistono e non sanno associare il nome di un repository a una macchina senza chiedere. Un breve file di istruzioni risolve entrambi i problemi. Incolla il blocco qui sotto nel `CLAUDE.md` del progetto, in `.cursorrules` o nel file che lo strumento legge.

## Template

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

## Personalizzazione

1. Sostituisci `<machine>` e `<repo>` con nomi reali.
2. Esegui `rdc repo list` per elencare i repository con le relative macchine e i GUID.
3. Esegui `rdc machine status <machine>` per verificare che una macchina sia raggiungibile.
4. Esegui `rdc --help-all` per vedere tutti i comandi.

## Dove ogni strumento lo legge

| Strumento | File |
|---|---|
| Claude Code | `CLAUDE.md` nella radice del progetto |
| Cursor | `.cursorrules` nella radice del progetto |
| Cline | Prompt di sistema o istruzioni del progetto |
| Windsurf | `.windsurfrules` nella radice del progetto |

## Correlati

- [Configurazione di Claude Code](/it/docs/ai-agents-claude-code)
- [Riferimento dell'output JSON](/it/docs/ai-agents-json-output)
- [Sicurezza degli AI Agent](/it/docs/ai-agents-safety)
