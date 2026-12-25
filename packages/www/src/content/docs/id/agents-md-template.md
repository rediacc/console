---
title: Templat AGENTS.md untuk Asisten AI
description: Templat siap salin untuk mengonfigurasi Claude Code, Cursor, dan asisten coding AI lain agar bekerja dengan infrastruktur Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: id
sourceHash: "de1d804c19fe0d7d"
---

Asisten coding AI mengarang flag `rdc` yang tidak ada dan tidak dapat memetakan nama repositori ke mesin tanpa bertanya. Sebuah file instruksi singkat mengatasi keduanya. Tempelkan blok di bawah ini ke `CLAUDE.md`, `.cursorrules`, atau file apa pun dalam proyek yang dibaca alat tersebut.

## Templat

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

## Sesuaikan

1. Ganti `<machine>` dan `<repo>` dengan nama yang sebenarnya.
2. Jalankan `rdc repo list` untuk menampilkan repositori beserta mesin dan GUID-nya.
3. Jalankan `rdc machine status <machine>` untuk memastikan sebuah mesin dapat dijangkau.
4. Jalankan `rdc --help-all` untuk melihat semua perintah.

## Tempat setiap alat membacanya

| Alat | File |
|---|---|
| Claude Code | `CLAUDE.md` di direktori utama proyek |
| Cursor | `.cursorrules` di direktori utama proyek |
| Cline | System prompt atau instruksi proyek |
| Windsurf | `.windsurfrules` di direktori utama proyek |

## Terkait

- [Penyiapan Claude Code](/id/docs/ai-agents-claude-code)
- [Referensi Keluaran JSON](/id/docs/ai-agents-json-output)
- [Keamanan Agen AI](/id/docs/ai-agents-safety)
