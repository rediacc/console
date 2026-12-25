---
title: "เทมเพลต AGENTS.md สำหรับผู้ช่วย AI"
description: "เทมเพลตพร้อมคัดลอกไปวาง สำหรับตั้งค่า Claude Code, Cursor และผู้ช่วยเขียนโค้ด AI อื่นๆ ให้ทำงานกับโครงสร้างพื้นฐานของ Rediacc"
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: th
sourceHash: "de1d804c19fe0d7d"
---

ผู้ช่วยเขียนโค้ด AI มักแต่งแฟล็กของ `rdc` ที่ไม่มีอยู่จริง และจับคู่ชื่อรีโพซิทอรีกับเครื่องไม่ได้ถ้าไม่ถาม ไฟล์คำแนะนำสั้นๆ แก้ได้ทั้งสองอย่าง วางบล็อกด้านล่างลงใน `CLAUDE.md`, `.cursorrules` หรือไฟล์ที่เครื่องมือนั้นอ่านในโปรเจกต์

## เทมเพลต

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

## ปรับแต่ง

1. แทน `<machine>` และ `<repo>` ด้วยชื่อจริง
2. รัน `rdc repo list` เพื่อดูรายการรีโพซิทอรีพร้อมเครื่องและ GUID
3. รัน `rdc machine status <machine>` เพื่อยืนยันว่าเข้าถึงเครื่องได้
4. รัน `rdc --help-all` เพื่อดูคำสั่งทั้งหมด

## เครื่องมือแต่ละตัวอ่านจากที่ใด

| เครื่องมือ | ไฟล์ |
|---|---|
| Claude Code | `CLAUDE.md` ที่รากของโปรเจกต์ |
| Cursor | `.cursorrules` ที่รากของโปรเจกต์ |
| Cline | system prompt หรือคำแนะนำของโปรเจกต์ |
| Windsurf | `.windsurfrules` ที่รากของโปรเจกต์ |

## ที่เกี่ยวข้อง

- [คู่มือตั้งค่า Claude Code](/th/docs/ai-agents-claude-code)
- [ข้อมูลอ้างอิงเอาต์พุต JSON](/th/docs/ai-agents-json-output)
- [ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)
