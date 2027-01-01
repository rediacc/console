---
title: "Πρότυπο AGENTS.md για βοηθούς AI"
description: "Πρότυπο για αντιγραφή και επικόλληση, για να ρυθμίσετε το Claude Code, το Cursor και άλλους βοηθούς προγραμματισμού AI ώστε να εργάζονται με υποδομή Rediacc."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: el
sourceHash: "de1d804c19fe0d7d"
---

Οι βοηθοί προγραμματισμού AI επινοούν επιλογές του `rdc` που δεν υπάρχουν και δεν μπορούν να αντιστοιχίσουν όνομα αποθετηρίου σε μηχάνημα χωρίς να ρωτήσουν. Ένα σύντομο αρχείο οδηγιών λύνει και τα δύο. Επικολλήστε το παρακάτω μπλοκ στο `CLAUDE.md` του έργου, στο `.cursorrules` ή σε όποιο αρχείο διαβάζει το εργαλείο.

## Πρότυπο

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

## Προσαρμογή

1. Αντικαταστήστε τα `<machine>` και `<repo>` με πραγματικά ονόματα.
2. Εκτελέστε `rdc repo list` για να δείτε τα αποθετήρια με τα μηχανήματά τους και τα GUID τους.
3. Εκτελέστε `rdc machine status <machine>` για να επιβεβαιώσετε ότι ένα μηχάνημα είναι προσβάσιμο.
4. Εκτελέστε `rdc --help-all` για να δείτε όλες τις εντολές.

## Από πού το διαβάζει κάθε εργαλείο

| Εργαλείο | Αρχείο |
|---|---|
| Claude Code | `CLAUDE.md` στη ρίζα του έργου |
| Cursor | `.cursorrules` στη ρίζα του έργου |
| Cline | Προτροπή συστήματος ή οδηγίες έργου |
| Windsurf | `.windsurfrules` στη ρίζα του έργου |

## Σχετικά

- [Οδηγός ρύθμισης του Claude Code](/el/docs/ai-agents-claude-code)
- [Αναφορά εξόδου JSON](/el/docs/ai-agents-json-output)
- [Ασφάλεια πρακτόρων AI](/el/docs/ai-agents-safety)
