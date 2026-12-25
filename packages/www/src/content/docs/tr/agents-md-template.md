---
title: Yapay Zekâ Asistanları için AGENTS.md Şablonu
description: Claude Code, Cursor ve diğer yapay zekâ kodlama asistanlarını Rediacc altyapısıyla çalışacak şekilde yapılandırmak için kopyala-yapıştır şablon.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: tr
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Yapay zekâ kodlama asistanları var olmayan `rdc` bayrakları uydurur ve sormadan bir depo adını makineyle eşleştiremez. Kısa bir yönerge dosyası ikisini de çözer. Aşağıdaki bloğu projenin `CLAUDE.md`, `.cursorrules` veya aracın okuduğu dosyaya yapıştırın.

## Şablon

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

## Özelleştirme

1. `<machine>` ve `<repo>` yerine gerçek adları yazın.
2. Depoları makineleri ve GUID'leriyle listelemek için `rdc repo list` çalıştırın.
3. Bir makineye ulaşılabildiğini doğrulamak için `rdc machine status <machine>` çalıştırın.
4. Tüm komutları görmek için `rdc --help-all` çalıştırın.

## Her aracın bunu nereden okuduğu

| Araç | Dosya |
|---|---|
| Claude Code | Proje kökündeki `CLAUDE.md` |
| Cursor | Proje kökündeki `.cursorrules` |
| Cline | Sistem istemi veya proje yönergeleri |
| Windsurf | Proje kökündeki `.windsurfrules` |

## İlgili sayfalar

- [Claude Code kurulumu](/en/docs/ai-agents-claude-code)
- [JSON çıktı başvurusu](/en/docs/ai-agents-json-output)
- [Yapay Zekâ Ajanı Güvenliği](/en/docs/ai-agents-safety)
